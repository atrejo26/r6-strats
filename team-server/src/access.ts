// Who may start a book on this server, and what its owner can do.
//
// With no OWNER_KEY, the server holds one team's book: the first one started (the team that
// deployed it). Nobody who finds the address can put a book of their own on it.
//
// With OWNER_KEY set to the public half of a key that only the owner holds (made on their own
// computer by `npm run owner -- setup`, tools/owner.ts), the server hosts the teams its owner
// approves. A book can be started only with an access code the owner signed: for one team name,
// used once, expiring within 30 days. The owner can also list and remove books with signed
// commands that expire in 10 minutes and are used once. The server holds no secret that could
// approve anyone: a copy of its database or settings can't make an access code.
import { HASH, now, Problem, type D1Like, type Env, type Json } from './common';

export type Access = 'one-team' | 'approved';

/** Access codes: "r6a1.<payload>.<signature>"; owner commands: "r6o1.<payload>.<signature>". */
export const GRANT = 'r6a1';
export const COMMAND = 'r6o1';
const MAX_AGE = { [GRANT]: 31 * 86_400, [COMMAND]: 600 } as const;
const TOKEN = /^(r6a1|r6o1)\.([A-Za-z0-9_-]{10,600})\.([A-Za-z0-9_-]{86})$/;
const NONCE = /^[a-f0-9]{32}$/;

const GUIDE = 'see “Run your own free server” on the team page';
export const MESSAGES = {
  oneTeam: `This server holds one team's book, and it already has one. Ask that team's captain for an invite, or set up your own free server (${GUIDE}).`,
  needsCode: `This server is private: starting a book on it needs an access code from its owner. Ask them for one, or set up your own free server (${GUIDE}).`,
  badCode: "That access code isn't valid for this server. Ask the server's owner for a new one.",
  otherName: "That access code is for a different team name. Use the exact name the server's owner approved.",
  expired: "That access code has expired. Ask the server's owner for a new one.",
  used: "That access code was already used. Ask the server's owner for a new one.",
} as const;

const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** The owner's public key, or null when the server holds one team's book. */
async function ownerKey(env: Env): Promise<CryptoKey | null> {
  const raw = env.OWNER_KEY?.trim();
  if (!raw) return null;
  try {
    if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) throw new Error('length');
    return await crypto.subtle.importKey('raw', bytes(raw), { name: 'Ed25519' }, false, ['verify']);
  } catch {
    throw new Problem("This server's OWNER_KEY isn't a key from `npm run owner -- setup`. Its owner needs to set it again.", 503);
  }
}

export async function serverAccess(env: Env): Promise<Access> {
  return (await ownerKey(env)) ? 'approved' : 'one-team';
}

/** The payload of a token the owner signed, checked for kind, signature and age; null when any is wrong. */
async function signed(key: CryptoKey, token: unknown, kind: typeof GRANT | typeof COMMAND): Promise<Json | null> {
  const m = typeof token === 'string' ? TOKEN.exec(token.trim()) : null;
  if (!m || m[1] !== kind) return null;
  try {
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, bytes(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    if (!ok) return null;
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes(m[2])));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const p = payload as Json;
    if (typeof p.id !== 'string' || !NONCE.test(p.id) || typeof p.exp !== 'number' || !Number.isSafeInteger(p.exp)) return null;
    if (p.exp > now() + MAX_AGE[kind]) return null;
    return p;
  } catch {
    return null;
  }
}

/** Marks a signed token used, so it works once. Its row goes when it would have expired anyway. */
async function spend(db: D1Like, id: string, until: number, used: string): Promise<void> {
  const done = await db.prepare('INSERT INTO spent(id,until) VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind(id, until).run();
  if (!done.meta.changes) throw new Problem(used, 403);
}

/**
 * Whether `account` may start a book here. On a one-team server the caller adds the guard that no
 * book exists; on an owner's server this checks and uses up the access code.
 */
export async function authorize(env: Env, db: D1Like, account: string, code: unknown, taken: () => Promise<boolean>): Promise<Access> {
  const key = await ownerKey(env);
  if (!key) return 'one-team';
  if (typeof code !== 'string' || !code.trim()) throw new Problem(MESSAGES.needsCode, 403);
  const grant = await signed(key, code, GRANT);
  if (!grant || typeof grant.account !== 'string' || !HASH.test(grant.account)) throw new Problem(MESSAGES.badCode, 403);
  if (grant.account !== account) throw new Problem(MESSAGES.otherName, 403);
  if (Number(grant.exp) <= now()) throw new Problem(MESSAGES.expired, 403);
  // a name that's taken is refused before the code is used, so the code still works for a new name's book
  if (await taken()) throw new Problem('A team with this name already has a book here. Ask its captain for an invite.', 409);
  await spend(db, String(grant.id), Number(grant.exp), MESSAGES.used);
  return 'approved';
}

/** The owner's commands: list the books, or remove one. */
export async function ownerRoute(env: Env, db: D1Like, input: Json): Promise<[unknown, number?]> {
  const key = await ownerKey(env);
  if (!key) return [{ error: 'Not found.' }, 404];
  const cmd = await signed(key, input.command, COMMAND);
  if (!cmd || Number(cmd.exp) <= now()) throw new Problem('That owner command is not signed by the owner, or it expired. Make a new one.', 403);
  await spend(db, String(cmd.id), Number(cmd.exp), 'That owner command was already used. Make a new one.');
  if (cmd.cmd === 'list') {
    const rows = await db.prepare(`SELECT t.account AS account, COUNT(s.id) AS strats, COALESCE(SUM(LENGTH(s.data)),0) AS bytes
      FROM teams t LEFT JOIN strats s ON s.account=t.account AND s.data IS NOT NULL GROUP BY t.account ORDER BY t.account`).all<{ account: string; strats: number; bytes: number }>();
    return [{ books: rows.results }];
  }
  if (cmd.cmd === 'remove' && typeof cmd.account === 'string' && HASH.test(cmd.account)) {
    const done = await db.batch([
      db.prepare('DELETE FROM strats WHERE account=?').bind(cmd.account),
      db.prepare('DELETE FROM sessions WHERE account=?').bind(cmd.account),
      db.prepare('DELETE FROM teams WHERE account=?').bind(cmd.account),
    ]);
    return [{ removed: done[2].meta.changes > 0 }];
  }
  throw new Problem('Unknown owner command.');
}
