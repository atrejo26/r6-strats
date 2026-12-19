// The team strat book: a small Cloudflare Worker with a D1 database that a team deploys for
// itself (README.md). It keeps strats end-to-end encrypted: browsers send a hash of the team's
// name, proofs derived from the PIN and recovery code, and ciphertext (src/model/team-crypto.ts).
// It can check a proof and store bytes; it can never read a strat. Each strat is its own row with
// the book revision it last changed at, so teammates editing different strats never collide, and
// a save based on an old revision of the same strat is refused (409) instead of overwriting.

export interface D1Result { meta: { changes: number } }
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
}
export interface D1Like {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
}
export interface Env { DB: D1Like }

export const LIMITS = {
  body: 600_000,       // one request
  strat: 500_000,      // one encrypted strat
  key: 200,            // an encrypted team key
  strats: 2000,        // live strats in a book
  page: 200,           // changes sent at once
  session: 43_200,     // seconds a sign-in lasts (12 hours)
  window: 900,         // seconds a rate limit counts over (15 minutes)
} as const;

const ENVELOPE = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const encoder = new TextEncoder();

class Problem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const now = () => Math.floor(Date.now() / 1000);
const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async (value: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

/** Equal strings, compared in time that doesn't depend on where they differ. */
function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

type Json = Record<string, unknown>;

function hash(v: unknown, what: string): string {
  if (typeof v !== 'string' || !HASH.test(v)) throw new Problem(`Invalid ${what}.`);
  return v;
}

function sealed(v: unknown, max: number, what: string): string {
  if (typeof v !== 'string' || v.length > max) throw new Problem(`The ${what} is too large or missing.`, typeof v === 'string' ? 413 : 400);
  if (!ENVELOPE.test(v)) throw new Problem(`The ${what} must arrive encrypted.`);
  return v;
}

async function body(request: Request): Promise<Json> {
  if (Number(request.headers.get('content-length') ?? 0) > LIMITS.body) throw new Problem('Request too large.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Problem('JSON body required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMITS.body) { await reader.cancel(); throw new Problem('Request too large.', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.length; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Problem('Invalid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Problem('JSON body required.');
  return parsed as Json;
}

/** Stale counters and sessions go as soon as they're stale, so nothing about a visit outlives its window. */
async function sweep(db: D1Like): Promise<void> {
  const t = now();
  await db.batch([db.prepare('DELETE FROM attempts WHERE until<=?').bind(t), db.prepare('DELETE FROM sessions WHERE expires<=?').bind(t)]);
}

async function limit(db: D1Like, key: string, max: number): Promise<void> {
  const row = await db.prepare('INSERT INTO attempts(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count')
    .bind(key, now() + LIMITS.window).first<{ count: number }>();
  if ((row?.count ?? 0) > max) throw new Problem('Too many attempts. Try again in 15 minutes.', 429);
}

/** The signed-in team, from the bearer token (only its hash is stored). */
async function signedIn(request: Request, db: D1Like): Promise<{ account: string; session: string }> {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new Problem('Sign in to the team.', 401);
  const session = await digest(token);
  const row = await db.prepare('SELECT account FROM sessions WHERE token=? AND expires>?').bind(session, now()).first<{ account: string }>();
  if (!row) throw new Problem('Session expired. Sign in again.', 401);
  return { account: row.account, session };
}

interface TeamRow { account: string; proof_hash: string; recovery_hash: string; key_pin: string; key_recovery: string; revision: number }

/** The team and whether `proof` matches its column `which`, checked in constant time whether or not the team exists. */
async function check(db: D1Like, account: string, proof: string, which: 'proof_hash' | 'recovery_hash'): Promise<TeamRow> {
  const row = await db.prepare('SELECT * FROM teams WHERE account=?').bind(account).first<TeamRow>();
  const ok = same(await digest(`${account}:${proof}`), row ? row[which] : '0'.repeat(64));
  if (!row || !ok) throw new Problem('Wrong team name, PIN or recovery code.', 401);
  return row;
}

type Answer = [unknown, number?];

async function route(path: string, request: Request, db: D1Like, client: string): Promise<Answer | null> {
  const m = request.method;
  if (path === '/team/create' && m === 'POST') {
    await sweep(db);
    await limit(db, `create:${client}`, 3);
    const input = await body(request), account = hash(input.account, 'team');
    const proof = hash(input.proof, 'PIN proof'), recovery = hash(input.recovery_proof, 'recovery proof');
    const keyPin = sealed(input.key_pin, LIMITS.key, 'team key'), keyRecovery = sealed(input.key_recovery, LIMITS.key, 'team key');
    const made = await db.prepare('INSERT INTO teams(account,proof_hash,recovery_hash,key_pin,key_recovery) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM teams WHERE account=?)')
      .bind(account, await digest(`${account}:${proof}`), await digest(`${account}:${recovery}`), keyPin, keyRecovery, account).run();
    if (!made.meta.changes) throw new Problem('A team with this name already has a book here. Ask its captain for an invite.', 409);
    return [{ revision: 0 }, 201];
  }
  if (['/team/login', '/team/recover', '/team/rekey', '/team/delete'].includes(path) && m === 'POST') {
    const input = await body(request), account = hash(input.account, 'team');
    await sweep(db);
    await limit(db, `ip:${client}`, 10);
    await limit(db, `team:${account}`, 10);
    if (path === '/team/login') {
      const row = await check(db, account, hash(input.proof, 'PIN proof'), 'proof_hash');
      const token = random(32), expires = now() + LIMITS.session;
      const made = await db.prepare('INSERT INTO sessions(token,account,expires) SELECT ?,account,? FROM teams WHERE account=? AND proof_hash=?')
        .bind(await digest(token), expires, account, row.proof_hash).run();
      if (!made.meta.changes) throw new Problem('The team PIN just changed. Ask for a new invite.', 401);
      return [{ token, expires, key_pin: row.key_pin }];
    }
    const row = await check(db, account, hash(input.recovery_proof, 'recovery proof'), 'recovery_hash');
    if (path === '/team/recover') return [{ key_recovery: row.key_recovery }];
    if (path === '/team/delete') {
      await db.batch([db.prepare('DELETE FROM strats WHERE account=?').bind(account), db.prepare('DELETE FROM sessions WHERE account=?').bind(account), db.prepare('DELETE FROM teams WHERE account=?').bind(account)]);
      return [{ ok: true }];
    }
    // a new PIN and recovery code for the same team key; every session ends, so old invites stop working
    const proof = hash(input.new_proof, 'PIN proof'), recovery = hash(input.new_recovery_proof, 'recovery proof');
    const keyPin = sealed(input.key_pin, LIMITS.key, 'team key'), keyRecovery = sealed(input.key_recovery, LIMITS.key, 'team key');
    const fresh = await digest(`${account}:${recovery}`);
    const done = await db.batch([
      db.prepare('UPDATE teams SET proof_hash=?,recovery_hash=?,key_pin=?,key_recovery=? WHERE account=? AND recovery_hash=?')
        .bind(await digest(`${account}:${proof}`), fresh, keyPin, keyRecovery, account, row.recovery_hash),
      db.prepare('DELETE FROM sessions WHERE account=? AND EXISTS(SELECT 1 FROM teams WHERE account=? AND recovery_hash=?)').bind(account, account, fresh),
    ]);
    if (!done[0].meta.changes) throw new Problem('The recovery code was just used.', 409);
    return [{ ok: true }];
  }

  const team = await signedIn(request, db);
  if (path === '/team/strats' && m === 'GET') {
    const since = Number(new URL(request.url).searchParams.get('since') ?? 0);
    if (!Number.isSafeInteger(since) || since < 0) throw new Problem('Invalid revision.');
    const head = await db.prepare('SELECT revision FROM teams WHERE account=?').bind(team.account).first<{ revision: number }>();
    const rows = await db.prepare('SELECT id,data,revision FROM strats WHERE account=? AND revision>? ORDER BY revision LIMIT ?')
      .bind(team.account, since, LIMITS.page + 1).all<{ id: string; data: string | null; revision: number }>();
    const more = rows.results.length > LIMITS.page;
    const strats = rows.results.slice(0, LIMITS.page);
    return [{ revision: more ? strats[strats.length - 1].revision : head?.revision ?? 0, more, strats }];
  }
  const put = /^\/team\/strats\/([^/]+)$/.exec(path);
  if (put && m === 'PUT') {
    const id = decodeURIComponent(put[1]);
    if (!ID.test(id)) throw new Problem('Invalid strat id.');
    const input = await body(request);
    const base = input.base;
    if (typeof base !== 'number' || !Number.isSafeInteger(base) || base < 0) throw new Problem('The revision the change is based on is required.');
    const data = input.data === null ? null : sealed(input.data, LIMITS.strat, 'strat');
    const current = await db.prepare('SELECT revision, data IS NOT NULL AS live FROM strats WHERE account=? AND id=?').bind(team.account, id).first<{ revision: number; live: number }>();
    if ((current?.revision ?? 0) !== base) return [{ error: 'A teammate changed this strat first.', revision: current?.revision ?? 0 }, 409];
    if (data !== null && !current?.live) {
      const n = await db.prepare('SELECT COUNT(*) AS n FROM strats WHERE account=? AND data IS NOT NULL').bind(team.account).first<{ n: number }>();
      if ((n?.n ?? 0) >= LIMITS.strats) throw new Problem(`A team book holds at most ${LIMITS.strats} strats.`, 413);
    }
    // the book's revision goes up and the strat takes it, in one transaction, only if the strat is
    // still at `base` and the session is still good (a rekey or logout may have raced this request)
    // (both statements carry the same guard, so either both change or neither does)
    const guard = 'EXISTS(SELECT 1 FROM sessions WHERE token=? AND account=? AND expires>?) AND COALESCE((SELECT revision FROM strats WHERE account=? AND id=?),0)=?';
    const args = [team.session, team.account, now(), team.account, id, base];
    const done = await db.batch([
      db.prepare(`UPDATE teams SET revision=revision+1 WHERE account=? AND ${guard}`).bind(team.account, ...args),
      db.prepare(`INSERT INTO strats(account,id,data,revision) SELECT ?,?,?,revision FROM teams WHERE account=? AND ${guard}
        ON CONFLICT(account,id) DO UPDATE SET data=excluded.data, revision=excluded.revision WHERE strats.revision=?`)
        .bind(team.account, id, data, team.account, ...args, base),
    ]);
    if (!done[0].meta.changes || !done[1].meta.changes) return [{ error: 'A teammate changed this strat first.', revision: base + 1 }, 409];
    const head = await db.prepare('SELECT revision FROM strats WHERE account=? AND id=?').bind(team.account, id).first<{ revision: number }>();
    return [{ revision: head?.revision ?? 0 }];
  }
  if (path === '/team/logout' && m === 'POST') {
    await db.prepare('DELETE FROM sessions WHERE token=?').bind(team.session).run();
    return [{ ok: true }];
  }
  return null;
}

const HEADERS: Record<string, string> = {
  // bearer tokens only: no cookies are read or set, so another site can't borrow a sign-in
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: HEADERS });
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return json({ error: 'HTTPS required.' }, 400);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
    try {
      if (url.pathname === '/health' && request.method === 'GET') return json({ service: 'r6-strats-team', version: 1, encrypted: true });
      // only a hash of the address, for rate limits, and its counter is deleted 15 minutes later
      const client = await digest(request.headers.get('CF-Connecting-IP') ?? 'local');
      const answer = await route(url.pathname, request, env.DB, client);
      return answer ? json(...answer) : json({ error: 'Not found.' }, 404);
    } catch (e) {
      // nothing about the request is logged: no path, address or body
      return e instanceof Problem ? json({ error: e.message }, e.status) : json({ error: 'The team book is unavailable. Try again later.' }, 503);
    }
  },
};
