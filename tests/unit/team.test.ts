// A team book used from two devices against the real server: sharing, seeing each other's changes,
// deletes, and a teammate's save never overwritten (the edit here is kept as a copy instead).
import { describe, expect, it } from 'vitest';
import { Books } from '../../src/model/books';
import { LocalStratStore, MemoryStorage } from '../../src/model/store';
import { TeamBook, type TeamEvent } from '../../src/model/team';
import { decodeInvite, encodeInvite, serverOrigin, TeamClient } from '../../src/model/team-client';
import { account, createTeam, decryptStrat, encryptStrat, TeamError, teamKey, teamName } from '../../src/model/team-crypto';
import { database, dump, SERVER, workerHttp } from './d1';
import { sample } from './helpers';

function device(env: ReturnType<typeof database>['env'], from?: string) {
  const storage = new MemoryStorage();
  const local = new LocalStratStore(new MemoryStorage());
  const team = new TeamBook(storage, workerHttp(env, from), local);
  const events: TeamEvent[] = [];
  team.on(e => events.push(e));
  return { storage, local, team, books: new Books(local, team), events };
}

async function twoDevices() {
  const { env, sql } = database();
  const a = device(env), b = device(env);
  const { pin, recovery } = await a.team.create(SERVER, '  Night   Owls ');
  await b.team.join(a.team.invite!);
  return { env, sql, a, b, pin, recovery };
}

describe('team book', () => {
  it('shares a strat, and a teammate sees it and their changes come back', async () => {
    const { a, b, sql } = await twoDevices();
    expect(a.team.name).toBe('Night Owls');
    const mine = sample();
    a.local.save(mine);
    const shared = a.team.share(mine)!;
    expect(a.local.get(mine.id)).toBeUndefined();
    expect(a.books.get(shared.id)?.name).toBe(mine.name);
    expect(a.team.pending).toBe(1);
    await a.team.sync();
    expect(a.team.pending).toBe(0);
    await b.team.sync();
    expect(b.team.list().map(s => s.name)).toEqual([mine.name]);

    const copy = b.books.get(shared.id)!;
    copy.notes = 'Rotate early';
    b.books.save(copy);
    await b.team.sync();
    await a.team.sync();
    expect(a.team.get(shared.id)!.notes).toBe('Rotate early');
    expect(a.events).toContainEqual({ kind: 'changed', ids: [shared.id] });
    // the server never saw the words
    expect(dump(sql).includes('Rotate early')).toBe(false);
  });

  it('keeps an edit as a copy when a teammate saved the strat while it was open', async () => {
    const { a, b } = await twoDevices();
    const s = a.team.share(sample())!;
    await a.team.sync();
    await b.team.sync();
    const open = a.books.get(s.id)!;          // A opens it…
    const theirs = b.books.get(s.id)!;
    theirs.name = 'Their version';
    b.books.save(theirs);
    await b.team.sync();                      // …B saves first…
    await a.team.sync();
    open.notes = 'My idea';
    a.books.save(open);                       // …so A's edit goes to a copy
    const conflict = a.events.find(e => e.kind === 'conflict');
    expect(conflict).toMatchObject({ kind: 'conflict', name: s.name });
    const copyId = (conflict as { copy: string }).copy;
    expect(a.local.get(copyId)).toMatchObject({ notes: 'My idea', name: `${s.name} (my edits)` });
    open.notes = 'My idea, refined';
    a.books.save(open);                       // later edits follow it into the same copy
    expect(a.local.get(copyId)!.notes).toBe('My idea, refined');
    expect(a.local.list()).toHaveLength(1);
    await a.team.sync();
    expect(a.team.get(s.id)!.name).toBe('Their version');
    // opening it again starts fresh from the team's version
    const again = a.books.get(s.id)!;
    again.notes = 'Agreed';
    a.books.save(again);
    await a.team.sync();
    await b.team.sync();
    expect(b.team.get(s.id)!.notes).toBe('Agreed');
  });

  it('keeps an unsynced edit as a copy when a teammate\'s save arrives first', async () => {
    const { a, b } = await twoDevices();
    const s = a.team.share(sample())!;
    await a.team.sync();
    await b.team.sync();
    const mine = a.books.get(s.id)!;
    mine.notes = 'offline edit';
    a.books.save(mine);                       // not synced yet
    const theirs = b.books.get(s.id)!;
    theirs.notes = 'their edit';
    b.books.save(theirs);
    await b.team.sync();
    await a.team.sync();
    expect(a.team.get(s.id)!.notes).toBe('their edit');
    expect(a.local.list().map(x => x.notes)).toEqual(['offline edit']);
  });

  it('passes deletes on, and brings back a strat a teammate changed after it was deleted here', async () => {
    const { a, b } = await twoDevices();
    const s = a.team.share(sample())!, t = a.team.share({ ...sample(), name: 'Second' })!;
    await a.team.sync();
    await b.team.sync();
    expect(a.books.remove(s.id)).toBe(true);
    expect(a.team.remove('nope')).toBe(false);
    await a.team.sync();
    await b.team.sync();
    expect(b.team.has(s.id)).toBe(false);
    // B changes t and A deletes it before seeing that: B's change wins
    const changed = b.books.get(t.id)!;
    changed.notes = 'still needed';
    b.books.save(changed);
    await b.team.sync();
    a.books.remove(t.id);
    await a.team.sync();
    expect(a.team.get(t.id)?.notes).toBe('still needed');
  });

  it('signs in again when the session runs out, and remembers the team after a reload', async () => {
    const { env, a } = await twoDevices();
    a.team.share(sample());
    await a.team.sync();
    const saved = JSON.parse(a.storage.getItem(TeamBook.KEY)!);
    saved.token = 'f'.repeat(64);
    a.storage.setItem(TeamBook.KEY, JSON.stringify(saved));
    const reloaded = new TeamBook(a.storage, workerHttp(env), a.local);
    expect(reloaded.connected).toBe(true);
    expect(reloaded.list()).toHaveLength(1);
    const s = reloaded.get(reloaded.list()[0].id)!;
    s.notes = 'after reload';
    reloaded.save(s);
    await reloaded.sync();
    expect(reloaded.status).toBe('idle');
    expect(reloaded.error).toBe('');
  });

  it('changes the PIN so old invites stop working, and deletes the team', async () => {
    const { a, b, recovery, env } = await twoDevices();
    const old = a.team.invite!;
    const nextRecovery = await a.team.rekey(recovery);
    expect(nextRecovery).toMatch(/^[a-f0-9]{48}$/);
    expect(a.team.invite!.pin).not.toBe(old.pin);
    await b.team.sync();
    expect(b.team.status).toBe('error');
    expect(b.team.error).toMatch(/invite no longer works/);
    await expect(device(env).team.join(old)).rejects.toThrow(/invite no longer works/);
    await device(env).team.join(a.team.invite!);
    await expect(a.team.rekey(recovery)).rejects.toThrow();  // the old recovery code is spent
    await a.team.deleteTeam(nextRecovery);
    expect(a.team.connected).toBe(false);
    expect(a.team.status).toBe('off');
  });

  it('leaves a team on this device only, and does nothing when not in one', async () => {
    const { a, b } = await twoDevices();
    b.team.leave();
    expect(b.team.connected).toBe(false);
    expect(b.team.list()).toEqual([]);
    expect(b.team.save(sample())).toBe(false);
    expect(b.team.share(sample())).toBeNull();
    await b.team.sync();
    await expect(b.team.rekey('a'.repeat(48))).rejects.toThrow(/Join or create/);
    expect(a.team.connected).toBe(true);
  });

  it('says what went wrong when the server is unreachable or the team exists', async () => {
    const { env } = database();
    const down = new TeamBook(new MemoryStorage(), async () => { throw new Error('offline'); }, new LocalStratStore(new MemoryStorage()));
    await expect(down.create(SERVER, 'Night Owls')).rejects.toThrow(/Couldn't reach/);
    await device(env).team.create(SERVER, 'Night Owls');
    await expect(device(env).team.create(SERVER, 'night owls')).rejects.toThrow(/already has a book/);
  });
});

describe('invites, addresses and encryption', () => {
  it('reads team book addresses, allowing only https on workers.dev (or this computer)', () => {
    expect(serverOrigin('r6-strats-team.owls.workers.dev/')).toBe('https://r6-strats-team.owls.workers.dev');
    expect(serverOrigin('http://localhost:8787')).toBe('http://localhost:8787');
    for (const bad of ['http://x.workers.dev', 'https://example.com', 'https://user:pw@x.workers.dev', 'nonsense value']) expect(() => serverOrigin(bad), bad).toThrow(TeamError);
  });

  it('packs an invite into a link and reads it back, refusing anything off', () => {
    const inv = { server: SERVER, name: 'Night Owls', pin: 'a'.repeat(24) };
    const data = encodeInvite(inv);
    expect(decodeInvite(`https://app.example/#join=${data}`)).toEqual(inv);
    expect(decodeInvite(data)).toEqual(inv);
    expect(decodeInvite(encodeInvite({ ...inv, pin: 'xyz' }))).toBeNull();
    expect(decodeInvite(encodeInvite({ ...inv, server: 'https://evil.example' }))).toBeNull();
    expect(decodeInvite('join=!!!')).toBeNull();
    expect(decodeInvite('')).toBeNull();
    expect(decodeInvite('e30')).toBeNull();
  });

  it('tidies team names, and treats case alike', async () => {
    expect(teamName('  Night\n Owls ')).toBe('Night Owls');
    expect(() => teamName('ab')).toThrow(TeamError);
    expect(await account('NIGHT owls')).toBe(await account('Night Owls'));
  });

  it('binds each strat to its id, and notices when the data was changed', async () => {
    const made = await createTeam('Night Owls');
    const key = await teamKey(made.key);
    const box = await encryptStrat(key, made.account, 'a', { name: 'x' });
    expect(await decryptStrat(key, made.account, 'a', box)).toEqual({ name: 'x' });
    await expect(decryptStrat(key, made.account, 'b', box)).rejects.toThrow(/changed/);
    await expect(decryptStrat(key, made.account, 'a', 'plain text')).rejects.toThrow(/encrypted/);
    await expect(decryptStrat(await teamKey('1'.repeat(64)), made.account, 'a', box)).rejects.toThrow(/changed/);
  });

  it('checks what the server sends back', async () => {
    const odd = new TeamClient(async () => ({ status: 200, body: { token: 'nope' } }), SERVER);
    await expect(odd.login('a', 'b')).rejects.toThrow(/does not expect/);
    const bad = new TeamClient(async () => ({ status: 200, body: { revision: -1 } }), SERVER);
    await expect(bad.changes('t', 0)).rejects.toThrow(/does not expect/);
    await expect(bad.put('t', 'a', null, 0)).rejects.toThrow(/does not expect/);
    const junk = new TeamClient(async () => ({ status: 200, body: { revision: 3, strats: [{ id: 'bad id', revision: 1 }, { id: 'ok', revision: 2, data: null }, 5] } }), SERVER);
    expect((await junk.changes('t', 0)).strats).toEqual([{ id: 'ok', revision: 2, data: null }]);
    const err = new TeamClient(async () => ({ status: 500, body: 'x' }), SERVER);
    await expect(err.logout('t')).rejects.toThrow(/answered 500/);
  });
});

describe('Books', () => {
  it('lists both places newest first, and routes each strat to where it is kept', async () => {
    const { a } = await twoDevices();
    const mine = { ...sample(), name: 'Mine' };
    a.books.save(mine);
    const shared = a.team.share({ ...sample(), name: 'Ours' })!;
    expect(a.books.list().map(s => s.name)).toEqual(['Ours', 'Mine']);
    expect(a.books.get(mine.id)?.name).toBe('Mine');
    expect(a.books.remove(mine.id)).toBe(true);
    expect(a.local.list()).toEqual([]);
    expect(a.books.remove(shared.id)).toBe(true);
    expect(a.team.list()).toEqual([]);
  });
});
