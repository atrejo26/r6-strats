// Who may start a book on a team server (team-server/src/access.ts), and the owner's tool that
// approves teams (team-server/tools/owner.ts), against the real worker over SQLite.
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../team-server/src/access';
import worker from '../../team-server/src/worker';
import { accessCode, accountFor, main, newKeyPem, ownerCommand, publicKeyOf, startLink } from '../../team-server/tools/owner';
import { LocalStratStore, MemoryStorage } from '../../src/model/store';
import { TeamBook } from '../../src/model/team';
import { accessCode as readCode, decodeStart, encodeStart } from '../../src/model/team-client';
import { account, createTeam } from '../../src/model/team-crypto';
import { database, dump, SERVER, workerHttp } from './d1';

const OWNER = newKeyPem();
const STRANGER = newKeyPem();

type Env = ReturnType<typeof database>['env'];

let ip = 0;

/** A request from a new address each time, so the rate limits don't get in the way. */
async function post(env: Env, path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': `192.0.2.${++ip % 250}` };
  const res = await worker.fetch(new Request(SERVER + path, { method: 'POST', headers, body: JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}

/** Starts a book named `name`, with an access code or none. */
async function start(env: Env, name: string, access?: string) {
  const { account: acct, locked: l } = await createTeam(name);
  return post(env, '/team/create', { account: acct, proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery, access });
}

const health = async (env: Env) => (await worker.fetch(new Request(`${SERVER}/health`), env)).json() as Promise<Record<string, unknown>>;
const device = (env: Env) => new TeamBook(new MemoryStorage(), workerHttp(env), new LocalStratStore(new MemoryStorage()));

describe('a server with no owner key holds one team’s book', () => {
  it('lets the first team start a book, and nobody after', async () => {
    const { env } = database();
    expect((await health(env)).access).toBe('one-team');
    expect((await start(env, 'Night Owls')).status).toBe(201);
    const second = await start(env, 'Day Larks');
    expect(second.status).toBe(403);
    expect(second.body.error).toBe(MESSAGES.oneTeam);
    // an access code means nothing here
    expect((await start(env, 'Day Larks', accessCode(OWNER, 'Day Larks', 7).code)).status).toBe(403);
    // the same name is the usual "taken"
    expect((await start(env, 'night owls')).status).toBe(409);
  });

  it('takes a new book once the old one is deleted', async () => {
    const { env } = database();
    const a = device(env);
    const { recovery } = await a.create(SERVER, 'Night Owls');
    await a.deleteTeam(recovery);
    expect((await start(env, 'Day Larks')).status).toBe(201);
  });
});

describe('a server with an owner key hosts the teams its owner approves', () => {
  const owned = () => database(publicKeyOf(OWNER)).env;

  it('needs an access code from the owner, for that team name', async () => {
    const env = owned();
    expect((await health(env)).access).toBe('approved');
    expect((await start(env, 'Night Owls')).body.error).toBe(MESSAGES.needsCode);
    expect((await start(env, 'Night Owls', accessCode(OWNER, 'Day Larks', 7).code)).body.error).toBe(MESSAGES.otherName);
    expect((await start(env, 'Night Owls', accessCode(STRANGER, 'Night Owls', 7).code)).body.error).toBe(MESSAGES.badCode);
    const good = accessCode(OWNER, 'Night Owls', 7).code;
    const flipped = good.slice(0, -3) + (good.at(-3) === 'A' ? 'B' : 'A') + good.slice(-2);
    expect((await start(env, 'Night Owls', flipped)).body.error).toBe(MESSAGES.badCode);
    // an owner command is not an access code
    expect((await start(env, 'Night Owls', ownerCommand(OWNER, 'list'))).body.error).toBe(MESSAGES.badCode);
    const past = accessCode(OWNER, 'Night Owls', 1, Date.now() - 2 * 86_400_000).code;
    expect((await start(env, 'Night Owls', past)).body.error).toBe(MESSAGES.expired);

    // the name matches however it's spaced or capitalised, as the app reads it
    expect((await start(env, '  night   OWLS ', good)).status).toBe(201);
    expect((await start(env, 'Day Larks', accessCode(OWNER, 'Day Larks', 30).code)).status).toBe(201);
  });

  it('uses a code once, but not on a name that is already taken', async () => {
    const env = owned();
    expect((await start(env, 'Night Owls', accessCode(OWNER, 'Night Owls', 7).code)).status).toBe(201);
    const spare = accessCode(OWNER, 'Night Owls', 7).code;
    expect((await start(env, 'Night Owls', spare)).status).toBe(409);
    // the owner removes the book; the spare code still works, once
    expect((await post(env, '/owner', { command: ownerCommand(OWNER, 'remove', accountFor('Night Owls')) })).body).toEqual({ removed: true });
    expect((await start(env, 'Night Owls', spare)).status).toBe(201);
    await post(env, '/owner', { command: ownerCommand(OWNER, 'remove', accountFor('Night Owls')) });
    expect((await start(env, 'Night Owls', spare)).body.error).toBe(MESSAGES.used);
  });

  it('starts the book from the app with the code, and refuses a code cut short', async () => {
    const env = owned();
    const code = accessCode(OWNER, 'Night Owls', 7).code;
    await expect(device(env).create(SERVER, 'Night Owls', code.slice(0, 60))).rejects.toThrow(/isn't complete/);
    await expect(device(env).create(SERVER, 'Night Owls')).rejects.toThrow(/private/);
    // a code pasted across lines still reads
    const captain = device(env);
    await captain.create(SERVER, 'Night Owls', `${code.slice(0, 50)}\n  ${code.slice(50)}`);
    expect(captain.connected).toBe(true);
  });

  it('lets only the owner list and remove books, each command once and for ten minutes', async () => {
    const { env, sql } = database(publicKeyOf(OWNER));
    const a = device(env);
    await a.create(SERVER, 'Night Owls', accessCode(OWNER, 'Night Owls', 7).code);
    const list = ownerCommand(OWNER, 'list');
    const listed = await post(env, '/owner', { command: list });
    expect(listed.body.books).toEqual([{ account: accountFor('Night Owls'), strats: 0, bytes: 0 }]);
    expect((await post(env, '/owner', { command: list })).status).toBe(403);
    expect((await post(env, '/owner', { command: ownerCommand(STRANGER, 'list') })).status).toBe(403);
    expect((await post(env, '/owner', { command: ownerCommand(OWNER, 'list', undefined, Date.now() - 11 * 60_000) })).status).toBe(403);
    expect((await post(env, '/owner', { command: accessCode(OWNER, 'Night Owls', 7).code })).status).toBe(403);
    expect((await post(env, '/owner', { command: ownerCommand(OWNER, 'remove', accountFor('Night Owls')) })).body).toEqual({ removed: true });
    await expect(device(env).join(a.invite!)).rejects.toThrow(/no longer works/);
    // the access code, the list and the remove: each kept as a random id, never as the code
    expect(sql.prepare('SELECT COUNT(*) AS n FROM spent').get()).toEqual({ n: 3 });
    expect(dump(sql)).not.toContain('r6a1');
    expect(dump(sql)).not.toContain('r6o1');
  });

  it('has no owner commands without an owner key, and says when the key is wrong', async () => {
    expect((await post(database().env, '/owner', { command: ownerCommand(OWNER, 'list') })).status).toBe(404);
    const broken = database('not-a-key').env;
    const res = await worker.fetch(new Request(`${SERVER}/health`), broken);
    expect(res.status).toBe(503);
  });
});

describe('the owner tool', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('names teams as the app does', async () => {
    for (const name of ['Night Owls', '  night   OWLS ', 'Équipe Ünïcode']) expect(accountFor(name)).toBe(await account(name));
    expect(() => accountFor('ab')).toThrow(/3 to 60/);
    expect(() => accessCode(OWNER, 'Night Owls', 31)).toThrow(/1 to 30 days/);
  });

  it('makes a start link the app reads', () => {
    const code = accessCode(OWNER, 'Night Owls', 7).code;
    const url = startLink('https://example.github.io/r6-strats/', 'https://owned.workers.dev', 'Night Owls', code);
    expect(url.startsWith('https://example.github.io/r6-strats/#start=')).toBe(true);
    const read = decodeStart(url);
    expect(read).toEqual({ server: 'https://owned.workers.dev', name: 'Night Owls', access: code });
    expect(decodeStart(encodeStart(read!))).toEqual(read);
    expect(decodeStart('#start=' + 'x'.repeat(30))).toBeNull();
    expect(decodeStart(encodeStart({ ...read!, access: 'r6a1.short' }))).toBeNull();
    expect(readCode('')).toBe('');
  });

  it('keeps the key private on this computer, and approves, lists and removes through the server', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'r6-owner-'));
    vi.stubEnv('R6_STRATS_OWNER_DIR', dir);
    const lines: string[] = [];
    const out = (l: string) => lines.push(l);
    await main(['setup'], out);
    const pem = readFileSync(join(dir, 'owner-key.pem'), 'utf8');
    if (process.platform !== 'win32') expect(statSync(join(dir, 'owner-key.pem')).mode & 0o077).toBe(0);
    expect(lines.join('\n')).toContain(publicKeyOf(pem));
    // setup again keeps the key
    await main(['setup'], out);
    expect(readFileSync(join(dir, 'owner-key.pem'), 'utf8')).toBe(pem);

    const { env } = database(publicKeyOf(pem));
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => worker.fetch(new Request(url, init), env));
    lines.length = 0;
    await main(['grant', 'Night Owls', '--server', 'https://owned.workers.dev', '--app', 'https://example.github.io/r6-strats'], out);
    const code = lines.join('\n').match(/r6a1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}/)![0];
    expect(lines.join('\n')).toContain('https://example.github.io/r6-strats/#start=');
    expect((await start(env, 'Night Owls', code)).status).toBe(201);

    lines.length = 0;
    await main(['list'], out);
    expect(lines.join('\n')).toMatch(/1 book\(s\)[\s\S]*Night Owls/);
    await main(['remove', 'Night Owls'], out);
    expect(lines.at(-1)).toMatch(/--yes/);
    await main(['remove', 'Night Owls', '--yes'], out);
    expect(lines.at(-1)).toBe('Removed the book of "Night Owls".');
    await main(['remove', 'Night Owls', '--yes'], out);
    expect(lines.at(-1)).toMatch(/no book/);
  });
});
