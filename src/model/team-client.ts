// Talking to a team strat book (team-server/), through an Http function the app hands in:
// src/app/http.ts is the only code that makes network requests, and tests pass the real worker
// instead. Every answer is checked for shape before it's used; the strats in it are still
// encrypted, and are decrypted and sanitized by TeamBook.
import { isId, isObj } from './parse';
import { TeamError, teamName, type Locked } from './team-crypto';

export interface HttpRequest { method: 'GET' | 'POST' | 'PUT'; url: string; token?: string; body?: unknown }
export interface HttpResponse { status: number; body: unknown }
export type Http = (req: HttpRequest) => Promise<HttpResponse>;

/** A strat as the server keeps it: still encrypted (null once deleted), with the revision it changed at. */
export interface RemoteStrat { id: string; data: string | null; revision: number }

/** A save the server refused because a teammate changed the strat first. */
export class Conflict extends TeamError {}

/**
 * A team book's address as typed, made into the origin the page connects to. It must be https on
 * workers.dev (the page's CSP allows nothing else), or http on this computer for development.
 */
export function serverOrigin(text: string): string {
  const t = text.trim();
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    throw new TeamError("That isn't a web address. It looks like https://r6-strats-team.yourname.workers.dev");
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.username || u.password || !(u.protocol === 'https:' || (local && u.protocol === 'http:'))) throw new TeamError('The team book must be an https address.');
  if (!local && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.workers\.dev$/.test(u.hostname)) {
    throw new TeamError('The team book must be on workers.dev. A custom domain needs adding to connect-src in vite.config.ts.');
  }
  return u.origin;
}

/** Everything a teammate needs to join: where the book is, the team's name, and the PIN. */
export interface Invite { server: string; name: string; pin: string }

const toB64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

export function encodeInvite(i: Invite): string {
  return toB64(JSON.stringify({ s: i.server, n: i.name, p: i.pin }));
}

/** The invite in a pasted link ("…#join=…") or its data alone; null when it isn't a good one. */
export function decodeInvite(text: string): Invite | null {
  const t = text.trim(), at = t.indexOf('join=');
  const data = at >= 0 ? t.slice(at + 5) : t;
  if (!data || data.length > 1000 || !/^[A-Za-z0-9_-]+$/.test(data)) return null;
  try {
    const raw: unknown = JSON.parse(fromB64(data));
    if (!isObj(raw) || typeof raw.s !== 'string' || typeof raw.n !== 'string' || typeof raw.p !== 'string' || !/^[a-f0-9]{24}$/.test(raw.p)) return null;
    return { server: serverOrigin(raw.s), name: teamName(raw.n), pin: raw.p };
  } catch {
    return null;
  }
}

/** An access code from a server's owner (team-server/tools/owner.ts): lets one team start a book there. */
export const ACCESS_CODE = /^r6a1\.[A-Za-z0-9_-]{10,600}\.[A-Za-z0-9_-]{86}$/;

/** The access code as pasted, or '' for none; a code cut short or mangled is refused here. */
export function accessCode(text: string): string {
  const t = text.replace(/\s+/g, '');
  if (t && !ACCESS_CODE.test(t)) throw new TeamError("That access code isn't complete. Copy it again from the message the server's owner sent.");
  return t;
}

/** What a server owner's link fills in to start a book: the server, the approved team name, the access code. */
export interface StartLink { server: string; name: string; access: string }

/** The start link in a pasted address ("…#start=…") or its data alone; null when it isn't a good one. */
export function decodeStart(text: string): StartLink | null {
  const t = text.trim(), at = t.indexOf('start=');
  const data = at >= 0 ? t.slice(at + 6) : t;
  if (!data || data.length > 2000 || !/^[A-Za-z0-9_-]+$/.test(data)) return null;
  try {
    const raw: unknown = JSON.parse(fromB64(data));
    if (!isObj(raw) || typeof raw.s !== 'string' || typeof raw.n !== 'string' || typeof raw.a !== 'string' || !ACCESS_CODE.test(raw.a)) return null;
    return { server: serverOrigin(raw.s), name: teamName(raw.n), access: raw.a };
  } catch {
    return null;
  }
}

export function encodeStart(s: StartLink): string {
  return toB64(JSON.stringify({ s: s.server, n: s.name, a: s.access }));
}

const num = (x: unknown): number => (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : -1);

export class TeamClient {
  constructor(private readonly http: Http, readonly origin: string) {}

  private async call(method: HttpRequest['method'], path: string, body?: unknown, token?: string): Promise<Record<string, unknown>> {
    let res: HttpResponse;
    try {
      res = await this.http({ method, url: this.origin + path, body, token });
    } catch {
      throw new TeamError("Couldn't reach the team book. Check your connection, or the address.");
    }
    const b = isObj(res.body) ? res.body : {};
    const said = typeof b.error === 'string' ? b.error.slice(0, 200) : `The team book answered ${res.status}.`;
    if (res.status === 409 && path.startsWith('/team/strats/')) throw new Conflict(said, 409);
    if (res.status < 200 || res.status >= 300) throw new TeamError(said, res.status);
    return b;
  }

  async create(account: string, l: Locked, access = ''): Promise<void> {
    await this.call('POST', '/team/create', { account, proof: l.proof, recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery, ...(access ? { access } : {}) });
  }

  async login(account: string, proof: string): Promise<{ token: string; expires: number; keyPin: unknown }> {
    const b = await this.call('POST', '/team/login', { account, proof });
    if (typeof b.token !== 'string' || !/^[a-f0-9]{64}$/.test(b.token) || num(b.expires) < 0) throw new TeamError('The team book answered in a way this app does not expect.');
    return { token: b.token, expires: num(b.expires), keyPin: b.key_pin };
  }

  async recover(account: string, recoveryProof: string): Promise<unknown> {
    return (await this.call('POST', '/team/recover', { account, recovery_proof: recoveryProof })).key_recovery;
  }

  async rekey(account: string, recoveryProof: string, l: Locked): Promise<void> {
    await this.call('POST', '/team/rekey', { account, recovery_proof: recoveryProof, new_proof: l.proof, new_recovery_proof: l.recovery_proof, key_pin: l.key_pin, key_recovery: l.key_recovery });
  }

  async remove(account: string, recoveryProof: string): Promise<void> {
    await this.call('POST', '/team/delete', { account, recovery_proof: recoveryProof });
  }

  async logout(token: string): Promise<void> {
    await this.call('POST', '/team/logout', {}, token);
  }

  /** The strats changed since revision `since`, and the revision to ask from next time. */
  async changes(token: string, since: number): Promise<{ revision: number; more: boolean; strats: RemoteStrat[] }> {
    const b = await this.call('GET', `/team/strats?since=${since}`, undefined, token);
    const strats = (Array.isArray(b.strats) ? b.strats : []).filter(isObj).flatMap(r =>
      isId(r.id) && num(r.revision) > 0 && (r.data === null || typeof r.data === 'string') ? [{ id: r.id, data: r.data as string | null, revision: num(r.revision) }] : []);
    const revision = num(b.revision);
    if (revision < 0) throw new TeamError('The team book answered in a way this app does not expect.');
    return { revision, more: b.more === true, strats };
  }

  /** Saves (or, with null, deletes) a strat based on the revision this device last saw; its new revision. */
  async put(token: string, id: string, data: string | null, base: number): Promise<number> {
    const rev = num((await this.call('PUT', `/team/strats/${encodeURIComponent(id)}`, { data, base }, token)).revision);
    if (rev <= base) throw new TeamError('The team book answered in a way this app does not expect.');
    return rev;
  }
}
