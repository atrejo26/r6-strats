// The team server on its own: sign-in, per-strat revisions, refusing anything unencrypted or too
// large, rate limits, and a database that holds no team name, PIN, key, token or strat.
import { describe, expect, it } from 'vitest';
import worker, { LIMITS } from '../../team-server/src/worker';
import { createTeam, credentials, encryptStrat, openKey, teamKey } from '../../src/model/team-crypto';
import { database, dump, SERVER } from './d1';

async function setup() {
  const { env, sql } = database();
  let n = 0;
  const call = async (path: string, method = 'GET', body?: unknown, token?: string, ip = `192.0.2.${++n}`) => {
    const headers: Record<string, string> = { 'CF-Connecting-IP': ip };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await worker.fetch(new Request(SERVER + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, headers: res.headers, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  };
  const made = await createTeam('Night Owls');
  const l = made.locked;
  expect((await call('/team/create', 'POST', { account: made.account, proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery })).status).toBe(201);
  const creds = await credentials(made.account, l.pin);
  const login = await call('/team/login', 'POST', { account: made.account, proof: creds.proof });
  const token = login.body.token as string;
  const key = await teamKey(made.key);
  const seal = (id: string, value: unknown) => encryptStrat(key, made.account, id, value);
  return { env, sql, call, made, creds, login, token, seal };
}

describe('team server', () => {
  it('signs in with the PIN proof and hands back the sealed team key', async () => {
    const { call, made, creds, login } = await setup();
    expect(login.status).toBe(200);
    expect(await openKey(creds, login.body.key_pin, 'pin')).toBe(made.key);
    expect((await call('/team/login', 'POST', { account: made.account, proof: '0'.repeat(64) })).status).toBe(401);
    expect((await call('/team/login', 'POST', { account: '1'.repeat(64), proof: creds.proof })).status).toBe(401);
    const l = made.locked;
    expect((await call('/team/create', 'POST', { account: made.account, proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery })).status).toBe(409);
    expect((await call('/team/strats')).status).toBe(401);
    expect((await call('/health')).body).toMatchObject({ service: 'r6-strats-team', encrypted: true });
    expect((await call('/nowhere', 'POST', {}, login.body.token as string)).status).toBe(404);
  });

  it('keeps a revision per strat, and refuses a save based on an old one', async () => {
    const { call, token, seal } = await setup();
    const put = async (id: string, base: number, value: unknown = { v: 1 }) => call(`/team/strats/${id}`, 'PUT', { data: value === null ? null : await seal(id, value), base }, token);
    expect((await put('a', 0)).body.revision).toBe(1);
    expect((await put('b', 0)).body.revision).toBe(2);
    const late = await put('a', 0);
    expect(late.status).toBe(409);
    expect(late.body.revision).toBe(1);
    expect((await put('a', 1)).body.revision).toBe(3);
    expect((await put('b', 2, null)).body.revision).toBe(4);  // deleted: a tombstone teammates learn from
    const all = await call('/team/strats?since=0', 'GET', undefined, token);
    expect(all.body.revision).toBe(4);
    expect((all.body.strats as { id: string; revision: number; data: string | null }[]).map(s => [s.id, s.revision, s.data === null])).toEqual([['a', 3, false], ['b', 4, true]]);
    expect(((await call('/team/strats?since=3', 'GET', undefined, token)).body.strats as unknown[])).toHaveLength(1);
    expect((await call('/team/strats?since=-1', 'GET', undefined, token)).status).toBe(400);
    expect((await call('/team/strats/bad%20id', 'PUT', { data: null, base: 0 }, token)).status).toBe(400);
    expect((await call('/team/strats/c', 'PUT', { data: null }, token)).status).toBe(400);
  });

  it('pages through a long list of changes', async () => {
    const { call, token, seal, sql, made } = await setup();
    const data = await seal('x', {});
    const ins = sql.prepare('INSERT INTO strats(account,id,data,revision) VALUES(?,?,?,?)');
    for (let i = 1; i <= LIMITS.page + 5; i++) ins.run(made.account, `s${i}`, data, i);
    sql.prepare('UPDATE teams SET revision=? WHERE account=?').run(LIMITS.page + 5, made.account);
    const first = await call('/team/strats?since=0', 'GET', undefined, token);
    expect(first.body).toMatchObject({ more: true, revision: LIMITS.page });
    const rest = await call(`/team/strats?since=${LIMITS.page}`, 'GET', undefined, token);
    expect(rest.body).toMatchObject({ more: false, revision: LIMITS.page + 5 });
  });

  it('refuses strats that are not encrypted, too large, or one too many', async () => {
    const { call, token, sql, made, seal } = await setup();
    expect((await call('/team/strats/a', 'PUT', { data: JSON.stringify({ name: 'plain' }), base: 0 }, token)).status).toBe(400);
    expect((await call('/team/strats/a', 'PUT', { data: `v1.${'A'.repeat(16)}.${'A'.repeat(LIMITS.strat)}`, base: 0 }, token)).status).toBe(413);
    expect((await call('/team/strats/a', 'PUT', 'nope', token)).status).toBe(400);
    expect((await call('/team/strats/a', 'PUT', { data: 'x'.repeat(LIMITS.body), base: 0 }, token)).status).toBe(413);
    const ins = sql.prepare('INSERT INTO strats(account,id,data,revision) VALUES(?,?,?,0)');
    for (let i = 0; i < LIMITS.strats; i++) ins.run(made.account, `s${i}`, 'v1.x');
    expect((await call('/team/strats/one-more', 'PUT', { data: await seal('one-more', {}), base: 0 }, token)).status).toBe(413);
  });

  it('holds nothing a reader of the database could use', async () => {
    const { call, token, seal, sql, made, login } = await setup();
    await call('/team/strats/a', 'PUT', { data: await seal('a', { name: 'Bank CEO rush', notes: 'Thermite on Lockers' }), base: 0 }, token);
    const stored = dump(sql).toLowerCase();
    for (const secret of ['night owls', 'bank ceo', 'thermite', made.locked.pin, made.locked.recovery, made.key, login.body.token as string]) {
      expect(stored.includes(secret.toLowerCase()), secret).toBe(false);
    }
  });

  it('changes the PIN with the recovery code, ending every session', async () => {
    const { call, made, creds, token } = await setup();
    const rec = await credentials(made.account, made.locked.recovery);
    const opened = await call('/team/recover', 'POST', { account: made.account, recovery_proof: rec.proof });
    expect(await openKey(rec, opened.body.key_recovery, 'recovery')).toBe(made.key);
    const next = (await createTeam('Night Owls')).locked;
    const body = { account: made.account, recovery_proof: rec.proof, new_proof: next.proof, new_recovery_proof: next.recovery_proof, key_pin: next.key_pin, key_recovery: next.key_recovery };
    expect((await call('/team/rekey', 'POST', body)).status).toBe(200);
    expect((await call('/team/rekey', 'POST', body)).status).toBe(401);  // the old recovery code is spent
    expect((await call('/team/strats', 'GET', undefined, token)).status).toBe(401);
    expect((await call('/team/login', 'POST', { account: made.account, proof: creds.proof })).status).toBe(401);
  });

  it('logs out, deletes a team with its recovery code, and limits attempts', async () => {
    const { call, made, token, creds, sql } = await setup();
    expect((await call('/team/logout', 'POST', {}, token)).status).toBe(200);
    expect((await call('/team/strats', 'GET', undefined, token)).status).toBe(401);
    for (let i = 0; i < 10; i++) await call('/team/login', 'POST', { account: made.account, proof: '0'.repeat(64) }, undefined, '198.51.100.1');
    expect((await call('/team/login', 'POST', { account: made.account, proof: creds.proof }, undefined, '198.51.100.1')).status).toBe(429);
    const rec = await credentials(made.account, made.locked.recovery);
    sql.exec('DELETE FROM attempts');
    expect((await call('/team/delete', 'POST', { account: made.account, recovery_proof: rec.proof })).status).toBe(200);
    // only the rate-limit counters stay (hashed addresses, gone in 15 minutes)
    expect(JSON.parse(dump(sql)).slice(0, 3)).toEqual([[], [], []]);
    const l = (await createTeam('Other team')).locked;
    for (let i = 0; i < 3; i++) await call('/team/create', 'POST', { account: String(i).repeat(64), proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery }, undefined, '203.0.113.9');
    expect((await call('/team/create', 'POST', { account: '9'.repeat(64), proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery }, undefined, '203.0.113.9')).status).toBe(429);
  });

  it('answers only over https, with no caching or referrer, and lets any page call it with a token', async () => {
    const { env } = await setup();
    expect((await worker.fetch(new Request('http://team.example/health'), env)).status).toBe(400);
    const pre = await worker.fetch(new Request(`${SERVER}/team/strats`, { method: 'OPTIONS' }), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('Authorization');
    const res = await worker.fetch(new Request(`${SERVER}/health`), env);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('set-cookie')).toBeNull();
    const broken = await worker.fetch(new Request(`${SERVER}/team/login`, { method: 'POST', body: JSON.stringify({ account: '1'.repeat(64) }) }), { DB: { prepare: () => { throw new Error('down'); }, batch: async () => [] } });
    expect(broken.status).toBe(503);
  });
});
