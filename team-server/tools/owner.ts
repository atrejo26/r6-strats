// The server owner's tool: `npm run owner -- <command>` in the team-server folder.
//
//   setup                      make your owner key (once), and show the public half for the server
//   key                        show the public half again
//   grant "<team name>"        an access code that lets that team start a book on your server
//   list                       the books on your server
//   remove "<team name>"       delete a team's book from your server
//
// The private key stays in a folder in your home directory (~/.r6-strats-owner, or the folder in
// R6_STRATS_OWNER_DIR) and never goes to the server: the server gets only the public half, so it
// can check what you signed but can't sign anything itself. Only someone with this file can
// approve teams. Access codes work once, for one team name, until they expire. The server's
// side of all this is src/access.ts.
//
// Runs on Node 22.6 or newer with no build step (Node strips the types), so it imports only node:.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DAY = 86_400;
const b64url = (b: Uint8Array | string) => Buffer.from(b).toString('base64url');

/** A team name as the app reads it (src/model/team-crypto.ts teamName). */
export function teamNameOf(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 3 || t.length > 60) throw new Error('A team name is 3 to 60 characters.');
  return t;
}

/** The team's id on the server, as the app makes it (src/model/team-crypto.ts account). */
export function accountFor(name: string): string {
  return createHash('sha256').update(`r6-strats-team:v1:${teamNameOf(name).toLowerCase()}`).digest('hex');
}

/** A new owner key, as PEM text to keep private. */
export function newKeyPem(): string {
  return generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

/** The public half of an owner key: the value for the server's OWNER_KEY. */
export function publicKeyOf(pem: string): string {
  const jwk = createPublicKey(createPrivateKey(pem)).export({ format: 'jwk' });
  if (typeof jwk.x !== 'string') throw new Error('That file is not an owner key.');
  return jwk.x;
}

function signToken(pem: string, kind: 'r6a1' | 'r6o1', payload: Record<string, unknown>): string {
  const body = `${kind}.${b64url(JSON.stringify({ ...payload, id: randomBytes(16).toString('hex') }))}`;
  return `${body}.${b64url(sign(null, Buffer.from(body), createPrivateKey(pem)))}`;
}

/** An access code: lets the team with this name start one book on the owner's server. */
export function accessCode(pem: string, name: string, days: number, nowMs = Date.now()): { code: string; account: string; expires: number } {
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error('An access code lasts 1 to 30 days.');
  const account = accountFor(name), expires = Math.floor(nowMs / 1000) + days * DAY;
  return { code: signToken(pem, 'r6a1', { account, exp: expires }), account, expires };
}

/** A command for the owner's server, good for 10 minutes and once. */
export function ownerCommand(pem: string, cmd: 'list' | 'remove', account?: string, nowMs = Date.now()): string {
  return signToken(pem, 'r6o1', { cmd, account, exp: Math.floor(nowMs / 1000) + 600 });
}

/** A link that opens the app's team page with the server, name and code filled in (src/model/team-client.ts decodeStart). */
export function startLink(app: string, server: string, name: string, code: string): string {
  return `${app.split('#')[0]}#start=${b64url(JSON.stringify({ s: server, n: teamNameOf(name), a: code }))}`;
}

/** A server or app address: https, or http on this computer for testing. */
export function address(text: string): string {
  const u = new URL(text.trim());
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) throw new Error(`Use an https:// address, not ${text}.`);
  return u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/$/, ''));
}

// ------------------------------------------------------------------ the command line ----

interface Settings { server?: string; app?: string }
interface Granted { [account: string]: { name: string; expires: string } }

const dir = () => process.env.R6_STRATS_OWNER_DIR || join(homedir(), '.r6-strats-owner');
const file = (name: string) => join(dir(), name);
const readJson = <T>(name: string, fallback: T): T => (existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf8')) as T : fallback);
const writeJson = (name: string, value: unknown) => writeFileSync(file(name), `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });

function loadKey(): string {
  if (!existsSync(file('owner-key.pem'))) throw new Error('No owner key on this computer yet. Run: npm run owner -- setup');
  return readFileSync(file('owner-key.pem'), 'utf8');
}

function flags(args: string[]): { words: string[]; opts: Map<string, string> } {
  const words: string[] = [], opts = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) words.push(a);
    else if (['--yes', '--force'].includes(a)) opts.set(a.slice(2), 'yes');
    else opts.set(a.slice(2), args[++i] ?? '');
  }
  return { words, opts };
}

/** The server (and app) address from --server/--app, remembered for next time. */
function where(opts: Map<string, string>): Settings {
  const s = readJson<Settings>('settings.json', {});
  if (opts.get('server')) s.server = address(opts.get('server')!);
  if (opts.get('app')) s.app = address(opts.get('app')!) + '/';
  if (opts.has('server') || opts.has('app')) writeJson('settings.json', s);
  return s;
}

async function send(server: string | undefined, command: string): Promise<Record<string, unknown>> {
  if (!server) throw new Error('Which server? Add --server https://your-server.workers.dev (it is remembered after that).');
  const res = await fetch(`${server}/owner`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command }) });
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (res.status === 404) throw new Error(`${server} has no OWNER_KEY yet. Run: npx wrangler secret put OWNER_KEY (in the team-server folder) and paste your public key.`);
  if (!res.ok) throw new Error(String(body.error ?? `The server answered ${res.status}.`));
  return body;
}

const HELP = `R6 Strats server owner tool

  npm run owner -- setup                     make your owner key (once)
  npm run owner -- key                       show the public key for OWNER_KEY again
  npm run owner -- grant "Team name" [--days 7] [--server URL] [--app URL]
                                             an access code that lets that team start a book
  npm run owner -- list [--server URL]       the books on your server
  npm run owner -- remove "Team name" --yes [--server URL]
                                             delete that team's book, for everyone

Your key is kept in ${dir()}. Keep it private and back it up.`;

export async function main(args: string[], out: (line: string) => void = line => console.log(line)): Promise<void> {
  const { words, opts } = flags(args);
  const [cmd, name] = words;
  mkdirSync(dir(), { recursive: true, mode: 0o700 });

  if (cmd === 'setup') {
    if (existsSync(file('owner-key.pem')) && !opts.has('force')) {
      out(`You already have an owner key (${file('owner-key.pem')}). Its public half:\n\n  ${publicKeyOf(loadKey())}\n\nTo replace it (old access codes stop working), run: npm run owner -- setup --force`);
      return;
    }
    writeFileSync(file('owner-key.pem'), newKeyPem(), { mode: 0o600 });
    out(`Your owner key is saved in ${file('owner-key.pem')}.
Keep that file private and back it up (a password manager is a good place): whoever has it can
approve teams on your server. If you lose it, run setup --force and set OWNER_KEY again.

Now give your server the public half. It is safe to share; it can only check what you sign:

  ${publicKeyOf(loadKey())}

In the team-server folder run this, and paste the line above when it asks:

  npx wrangler secret put OWNER_KEY

From then on your server only starts books for teams you give an access code
(npm run owner -- grant "Team name").`);
    return;
  }
  if (cmd === 'key') { out(publicKeyOf(loadKey())); return; }
  if (cmd === 'grant') {
    if (!name) throw new Error('Which team? npm run owner -- grant "Team name"');
    const pem = loadKey(), s = where(opts), team = teamNameOf(name);
    const { code, account, expires } = accessCode(pem, team, Number(opts.get('days') ?? 7));
    const until = new Date(expires * 1000).toISOString().slice(0, 10);
    const granted = readJson<Granted>('granted.json', {});
    granted[account] = { name: team, expires: until };
    writeJson('granted.json', granted);
    out(`Access code for "${team}": it works once, until ${until}.\n\n${code}\n`);
    if (s.app && s.server) out(`Or send this link, which fills everything in:\n\n${startLink(s.app, s.server, team, code)}\n`);
    out(`Send it privately to the team's captain. In R6 Strats they open "Share strats with your team",
then under "Start a book" enter${s.server ? ` the server ${s.server},` : ' your server\'s address,'} the team name "${team}" exactly, and the code.`);
    return;
  }
  if (cmd === 'list') {
    const s = where(opts), granted = readJson<Granted>('granted.json', {});
    const { books } = await send(s.server, ownerCommand(loadKey(), 'list'));
    const rows = Array.isArray(books) ? books as { account: string; strats: number; bytes: number }[] : [];
    out(rows.length ? `${rows.length} book(s) on ${s.server}:` : `No books on ${s.server} yet.`);
    for (const b of rows) out(`  ${(granted[b.account]?.name ?? `(unknown name, ${b.account.slice(0, 12)}…)`).padEnd(40)} ${String(b.strats).padStart(5)} strats  ${(b.bytes / 1024).toFixed(1).padStart(8)} KB`);
    return;
  }
  if (cmd === 'remove') {
    if (!name) throw new Error('Which team? npm run owner -- remove "Team name" --yes');
    const account = /^[a-f0-9]{64}$/.test(name) ? name : accountFor(name);
    if (!opts.has('yes')) { out(`This deletes the book of "${name}" and every strat in it, for everyone. Run again with --yes to do it.`); return; }
    const { removed } = await send(where(opts).server, ownerCommand(loadKey(), 'remove', account));
    out(removed ? `Removed the book of "${name}".` : `There is no book for "${name}" on that server.`);
    return;
  }
  out(HELP);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
