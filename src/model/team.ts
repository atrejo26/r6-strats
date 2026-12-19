// A team strat book on this device. It keeps the team's strats here too (so they open at once
// and offline), and keeps them the same as the server's: it pulls teammates' changes, pushes
// ours, and never overwrites a teammate's change. When a teammate saved a strat while it was being
// edited here, the edit carries on in a copy in My strats instead, and the person is told.
// It's a StratRepository, so the editor saves to it like anywhere else. It touches neither the DOM
// nor the network: requests go through the Http function it's given, state through a KeyValueStorage.
import { anchor } from './anchors';
import { isObj, newId } from './parse';
import type { KeyValueStorage, StratRepository } from './store';
import { copyStrat, type Strat } from './strat';
import { accessCode, Conflict, serverOrigin, TeamClient, type Http, type Invite } from './team-client';
import { account, createTeam, credentials, decryptStrat, encryptStrat, lock, openKey, TeamError, teamKey, teamName } from './team-crypto';
import { sanitize } from './validate';

/** What's kept on this device, in storage. */
interface Saved {
  server: string;
  name: string;
  account: string;
  pin: string;
  key: string;
  token: string | null;
  expires: number;
  /** The book's revision this device has pulled up to. */
  cursor: number;
  strats: Strat[];
  /** Each strat's revision on the server, as this device last saw it. */
  revs: Record<string, number>;
  /** Changed or deleted here, and not yet on the server. */
  dirty: string[];
  gone: string[];
  synced: number;
}

export type TeamEvent =
  | { kind: 'changed'; ids: string[] }               // teammates' changes arrived
  | { kind: 'status' }                               // connected, left, syncing, synced or failed
  | { kind: 'conflict'; name: string; copy: string } // an edit here was kept as a copy
  | { kind: 'dirty' };                               // there's something to push

export type TeamStatus = 'off' | 'idle' | 'syncing' | 'error';

const isSaved = (x: unknown): x is Saved => isObj(x) && typeof x.server === 'string' && typeof x.name === 'string' && typeof x.account === 'string'
  && typeof x.pin === 'string' && typeof x.key === 'string' && /^[a-f0-9]{64}$/.test(x.key) && typeof x.cursor === 'number' && Array.isArray(x.strats) && isObj(x.revs);

export class TeamBook implements StratRepository {
  static readonly KEY = 'r6strats.team.v1';
  private s: Saved | null = null;
  private readonly cache = new Map<string, Strat>();
  private dirty = new Set<string>();
  private gone = new Set<string>();
  /** The revision each strat had when it was opened for editing here. */
  private readonly opened = new Map<string, number>();
  /** Strats whose edits here now go to a copy in My strats (a teammate saved first). */
  private readonly diverted = new Map<string, string>();
  private readonly listeners = new Set<(e: TeamEvent) => void>();
  private running: Promise<void> | null = null;
  private st: TeamStatus = 'off';
  private problem = '';

  constructor(private readonly storage: KeyValueStorage, private readonly http: Http, private readonly local: StratRepository) {
    this.load();
  }

  // -------------------------------------------------------------- reading ----

  get connected(): boolean { return !!this.s; }
  get name(): string { return this.s?.name ?? ''; }
  get server(): string { return this.s?.server ?? ''; }
  get synced(): number { return this.s?.synced ?? 0; }
  get status(): TeamStatus { return this.st; }
  get error(): string { return this.problem; }
  get pending(): number { return this.dirty.size + this.gone.size; }
  get invite(): Invite | null { return this.s && { server: this.s.server, name: this.s.name, pin: this.s.pin }; }

  has(id: string): boolean { return this.cache.has(id); }

  on(fn: (e: TeamEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ------------------------------------------------------ StratRepository ----

  list(): Strat[] {
    return [...this.cache.values()].sort((a, b) => b.updated - a.updated);
  }

  get(id: string): Strat | undefined {
    const s = this.cache.get(id);
    if (!s) return undefined;
    this.opened.set(id, this.s?.revs[id] ?? 0);
    this.diverted.delete(id);
    return structuredClone(s);
  }

  save(s: Strat): boolean {
    if (!this.s) return false;
    const copy = this.diverted.get(s.id);
    if (copy) return this.local.save({ ...structuredClone(s), id: copy, name: `${s.name} (my edits)`.slice(0, 80) });
    const seen = this.s.revs[s.id] ?? 0;
    if (this.cache.has(s.id) && (this.opened.get(s.id) ?? seen) !== seen) return this.divert(s);
    s.updated = Date.now();
    anchor(s);
    this.cache.set(s.id, structuredClone(s));
    this.dirty.add(s.id);
    this.emit({ kind: 'dirty' });
    return this.persist();
  }

  remove(id: string): boolean {
    if (!this.s || !this.cache.delete(id)) return false;
    this.dirty.delete(id);
    if (this.s.revs[id]) this.gone.add(id);
    this.emit({ kind: 'dirty' });
    return this.persist();
  }

  /** Moves a strat from My strats into the team book, with a new id so it can't clash with a teammate's copy. */
  share(s: Strat): Strat | null {
    if (!this.s) return null;
    const moved = { ...structuredClone(s), id: newId() };
    if (!this.save(moved)) return null;
    this.local.remove(s.id);
    return moved;
  }

  // ---------------------------------------------------------- connecting ----

  /**
   * Makes a new team book on a server. The PIN goes in the invite; the recovery code is shown once.
   * A server its owner shares needs the access code they gave this team.
   */
  async create(serverText: string, nameText: string, accessText = ''): Promise<{ pin: string; recovery: string }> {
    const server = serverOrigin(serverText), name = teamName(nameText), access = accessCode(accessText);
    const made = await createTeam(name);
    await new TeamClient(this.http, server).create(made.account, made.locked, access);
    this.start({ server, name, account: made.account, pin: made.locked.pin, key: made.key });
    return { pin: made.locked.pin, recovery: made.locked.recovery };
  }

  /** Joins a team from an invite: signs in with its PIN to get the team key, then pulls the book. */
  async join(invite: Invite): Promise<void> {
    const acct = await account(invite.name);
    const { key, token, expires } = await this.signIn(new TeamClient(this.http, invite.server), acct, invite.pin);
    this.start({ server: invite.server, name: teamName(invite.name), account: acct, pin: invite.pin, key });
    this.s!.token = token;
    this.s!.expires = expires;
    await this.sync();
  }

  /** Forgets the team on this device. The book stays on the server for everyone else. */
  leave(): void {
    const token = this.s?.token, client = this.client();
    if (token && client) void client.logout(token).catch(() => undefined);
    this.s = null;
    this.cache.clear();
    this.dirty.clear();
    this.gone.clear();
    try { this.storage.setItem(TeamBook.KEY, ''); } catch { /* nothing kept to clear */ }
    this.setStatus('off');
  }

  /** A new PIN (so old invites stop working), from the recovery code; returns the new recovery code. */
  async rekey(recovery: string): Promise<string> {
    const s = this.need(), client = this.client()!;
    const creds = await credentials(s.account, recovery);
    const key = await openKey(creds, await client.recover(s.account, creds.proof), 'recovery');
    const next = await lock(s.account, key);
    await client.rekey(s.account, creds.proof, next);
    s.pin = next.pin;
    s.token = null;
    this.persist();
    return next.recovery;
  }

  /** Deletes the team book from the server for everyone, with the recovery code, and leaves it. */
  async deleteTeam(recovery: string): Promise<void> {
    const s = this.need();
    await this.client()!.remove(s.account, (await credentials(s.account, recovery)).proof);
    this.leave();
  }

  // -------------------------------------------------------------- syncing ----

  /** Pulls teammates' changes and pushes this device's; one at a time, however often it's asked. */
  sync(): Promise<void> {
    if (!this.s) return Promise.resolve();
    this.running ??= this.syncOnce().finally(() => { this.running = null; });
    return this.running;
  }

  private async syncOnce(): Promise<void> {
    this.setStatus('syncing');
    try {
      const changed = await this.pull();
      if (await this.push()) changed.push(...await this.pull());  // a teammate saved between our pull and push
      if (!this.s) return;
      this.s.synced = Date.now();
      this.persist();
      this.problem = '';
      this.setStatus('idle');
      if (changed.length) this.emit({ kind: 'changed', ids: [...new Set(changed)] });
    } catch (e) {
      this.problem = e instanceof TeamError ? e.message : 'Syncing with the team book failed.';
      if (this.s) this.setStatus('error');
    }
  }

  private async pull(): Promise<string[]> {
    const s = this.need(), key = await teamKey(s.key), changed: string[] = [];
    for (let more = true; more;) {
      const page = await this.authed(t => this.client()!.changes(t, s.cursor));
      for (const r of page.strats) {
        if (r.revision <= (s.revs[r.id] ?? 0)) continue;  // our own save, coming back
        if (this.dirty.has(r.id)) this.divert(this.cache.get(r.id)!);
        s.revs[r.id] = r.revision;
        this.gone.delete(r.id);
        changed.push(r.id);
        if (r.data === null) { this.cache.delete(r.id); continue; }
        try {
          const strat = sanitize({ ...(await decryptStrat(key, s.account, r.id, r.data) as object), id: r.id });
          if (strat) this.cache.set(r.id, strat);
        } catch (e) {
          this.problem = e instanceof TeamError ? e.message : 'A strat in the team book could not be read.';
        }
      }
      s.cursor = Math.max(s.cursor, page.revision);
      more = page.more;
    }
    this.persist();
    return changed;
  }

  /** Pushes changes; true when a teammate's save got there first for any of them. */
  private async push(): Promise<boolean> {
    const s = this.need(), key = await teamKey(s.key);
    let raced = false;
    for (const id of [...this.dirty, ...this.gone]) {
      const strat = this.cache.get(id), base = s.revs[id] ?? 0;
      if (!strat && !this.gone.has(id)) { this.dirty.delete(id); continue; }
      try {
        const data = strat ? await encryptStrat(key, s.account, id, strat) : null;
        const rev = await this.authed(t => this.client()!.put(t, id, data, base));
        s.revs[id] = rev;
        if (this.opened.get(id) === base) this.opened.set(id, rev);
        this.dirty.delete(id);
        this.gone.delete(id);
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
        raced = true;
        this.gone.delete(id);  // a teammate changed a strat deleted here: theirs comes back
      }
    }
    this.persist();
    return raced;
  }

  // -------------------------------------------------------------- helpers ----

  /** Keeps an edit made here as a copy in My strats, and sends later edits of the strat there too. */
  private divert(s: Strat): boolean {
    const copy = copyStrat(s, `${s.name} (my edits)`);
    this.diverted.set(s.id, copy.id);
    this.dirty.delete(s.id);
    const ok = this.local.save(copy);
    this.emit({ kind: 'conflict', name: s.name, copy: copy.id });
    return ok;
  }

  private async signIn(client: TeamClient, acct: string, pin: string): Promise<{ key: string; token: string; expires: number }> {
    const creds = await credentials(acct, pin);
    let r;
    try {
      r = await client.login(acct, creds.proof);
    } catch (e) {
      if (e instanceof TeamError && e.status === 401) throw new TeamError('That invite no longer works: the team name or PIN is wrong, or the PIN was changed. Ask for a new invite.', 401);
      throw e;
    }
    return { key: await openKey(creds, r.keyPin, 'pin'), token: r.token, expires: r.expires };
  }

  /** Runs a request with a session, signing in again once if the session ran out. */
  private async authed<T>(fn: (token: string) => Promise<T>): Promise<T> {
    const s = this.need();
    for (let tries = 0; ; tries++) {
      if (!s.token || s.expires * 1000 < Date.now() + 60_000) {
        const fresh = await this.signIn(this.client()!, s.account, s.pin);
        Object.assign(s, { token: fresh.token, expires: fresh.expires, key: fresh.key });
      }
      try {
        return await fn(s.token!);
      } catch (e) {
        if (!(e instanceof TeamError) || e.status !== 401 || tries) throw e;
        s.token = null;
      }
    }
  }

  private start(c: Pick<Saved, 'server' | 'name' | 'account' | 'pin' | 'key'>): void {
    this.s = { ...c, token: null, expires: 0, cursor: 0, strats: [], revs: {}, dirty: [], gone: [], synced: 0 };
    this.cache.clear();
    this.dirty.clear();
    this.gone.clear();
    this.persist();
    this.setStatus('idle');
  }

  private client(): TeamClient | null {
    return this.s && new TeamClient(this.http, this.s.server);
  }

  private need(): Saved {
    if (!this.s) throw new TeamError('Join or create a team first.');
    return this.s;
  }

  private load(): void {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(TeamBook.KEY) || 'null');
      if (!isSaved(raw)) return;
      this.s = raw;
      for (const x of raw.strats) { const s = sanitize(x); if (s) this.cache.set(s.id, s); }
      this.dirty = new Set((raw.dirty ?? []).filter(id => this.cache.has(id)));
      this.gone = new Set(raw.gone ?? []);
      this.st = 'idle';
    } catch {
      this.s = null;
    }
  }

  private persist(): boolean {
    if (!this.s) return false;
    try {
      this.storage.setItem(TeamBook.KEY, JSON.stringify({ ...this.s, strats: [...this.cache.values()], dirty: [...this.dirty], gone: [...this.gone] }));
      return true;
    } catch {
      return false;
    }
  }

  private setStatus(st: TeamStatus): void {
    this.st = st;
    this.emit({ kind: 'status' });
  }

  private emit(e: TeamEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }
}
