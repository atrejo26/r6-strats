import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorState, SAVE_DELAY, type Topic } from '../../src/editor/state';
import { LIMITS } from '../../src/model/limits';
import { LocalStratStore, MemoryStorage, type StratRepository } from '../../src/model/store';
import { createStrat } from '../../src/model/strat';
import { ARCHIVES, OFFICE, sample, TUCK } from './helpers';

function editor(readonly = false, repository: StratRepository | null = null) {
  const st = new EditorState(sample(), { readonly, repository });
  const seen: Topic[] = [];
  const notices: string[] = [];
  const topics: Topic[] = ['meta', 'players', 'items', 'moved', 'phases', 'phase', 'floor', 'player', 'tool', 'selection', 'draft', 'history'];
  for (const t of topics) st.events.on(t, () => seen.push(t));
  st.events.on('notice', m => notices.push(m!));
  return { st, seen, notices };
}

describe('EditorState', () => {
  it('opens on the strat site floor, with the first player and Select', () => {
    const { st } = editor();
    expect(st.floor.name).toBe('2F');
    expect(st.player).toBe(0);
    expect(st.tool).toBe('select');
    expect(st.util).toBe('reinforce');
    expect(st.items).toHaveLength(4);
    expect(st.itemsOnFloor()).toHaveLength(4);
    expect(st.countOn('1F')).toBe(0);
    expect(st.comms().phaseLines(st.currentPhase)[0].who).toBe('Valkyrie');
    expect(st.staleCount()).toBe(0);
    expect(() => new EditorState({ ...sample(), map: 'nowhere' })).toThrow();
  });

  it('places, moves and removes items, each one undo step', () => {
    const { st, seen } = editor();
    st.showPlayer(2);
    st.placeOperator(TUCK);
    expect(st.items.filter(i => i.k === 'op')).toHaveLength(2);
    st.placeOperator(ARCHIVES);  // the same player's operator moves
    expect(st.items.filter(i => i.k === 'op')).toHaveLength(2);
    st.placeUtility(OFFICE);
    expect(st.items.at(-1)).toMatchObject({ k: 'util', u: 'reinforce', p: 2 });
    st.remove(st.items.at(-1)!.id);
    expect(seen).toContain('items');
    st.undo();
    expect(st.items.at(-1)!.k).toBe('util');
    st.undo(); st.undo(); st.undo();
    expect(st.items).toHaveLength(4);
    expect(st.canUndo).toBe(false);
    st.redo();
    expect(st.items).toHaveLength(5);
  });

  it('asks for a player before placing an operator, and for text before a note', () => {
    const { st, notices } = editor();
    st.showPlayer(null);
    st.placeOperator(TUCK);
    expect(notices.at(-1)).toMatch(/Pick a player/);
    expect(st.placeNote(TUCK)).toBe(false);
    st.setNoteText('  rotate here ');
    expect(st.placeNote(TUCK)).toBe(true);
    expect(st.items.at(-1)).toMatchObject({ k: 'note', text: 'rotate here', p: null });
    expect(st.noteText).toBe('');
    st.showPlayer(9);
    expect(st.player).toBe(0);
  });

  it('draws a route point by point, and keeps only routes of two points or more', () => {
    const { st } = editor();
    st.addRoutePoint(OFFICE);
    st.finishDraft();
    expect(st.items).toHaveLength(4);
    st.addRoutePoint(OFFICE);
    st.addRoutePoint(TUCK);
    expect(st.draft).toHaveLength(2);
    st.setTool('erase');  // switching tools finishes it
    expect(st.draft).toBeNull();
    expect(st.items).toHaveLength(5);
    st.addRoutePoint(OFFICE);
    st.cancelDraft();
    expect(st.draft).toBeNull();
    st.cancelDraft();
  });

  it('finishes a route that reaches the point limit', () => {
    const { st } = editor();
    for (let i = 0; i <= LIMITS.routePts; i++) st.addRoutePoint([i / 100, 0.5]);
    expect(st.draft).toBeNull();
    expect(st.items.at(-1)).toMatchObject({ k: 'route' });
  });

  it('turns a burst of typing into one undo step, and none if nothing changed', () => {
    const { st } = editor();
    st.beginEdit();
    st.setName('B');
    st.setName('Bo');
    st.setName('Border hold');
    st.endEdit(['meta']);
    expect(st.strat.name).toBe('Border hold');
    st.undo();
    expect(st.strat.name).toBe('Border defence, Armory / Archives');
    expect(st.canUndo).toBe(false);
    st.beginEdit();
    st.endEdit();
    expect(st.canUndo).toBe(false);
    st.endEdit();
  });

  it('edits players, notes, phase names, sites and note text', () => {
    const { st } = editor();
    st.setPlayer(3, 'op', ' Smoke ');
    st.setPlayer(3, 'role', 'Anchor');
    st.setPlayer(9, 'op', 'nobody');
    expect(st.strat.players[3]).toMatchObject({ op: 'Smoke', role: 'Anchor' });
    st.setNotes('x'.repeat(5000));
    expect(st.strat.notes).toHaveLength(LIMITS.notes);
    st.setPhaseName('   ');
    expect(st.currentPhase.name).toBe('Phase');
    st.setSite('1');
    expect(st.strat.site).toBe('1');
    expect(st.floor.name).toBe('1F');
    st.setSite('nope');
    expect(st.strat.site).toBeNull();
    st.showFloor('2F');
    const n = st.items.find(i => i.k === 'note')!;
    st.setNoteItemText(n.id, '  push  ');
    expect(st.item(n.id)).toMatchObject({ text: 'push' });
    st.setNoteItemText(n.id, '   ');
    expect(st.item(n.id)).toMatchObject({ text: 'push' });
  });

  it('adds a phase from this phase\'s operators, and deletes it again', () => {
    const { st, notices } = editor();
    st.addPhase();
    expect(st.phase).toBe(1);
    expect(st.currentPhase.name).toBe('Round start');
    expect(st.items.map(i => i.k)).toEqual(['op']);
    expect(st.items[0].id).not.toBe(st.strat.phases[0].items[0].id);
    st.deletePhase();
    expect(st.strat.phases).toHaveLength(1);
    expect(st.phase).toBe(0);
    expect(notices.at(-1)).toMatch(/Undo brings it back/);
    st.deletePhase();
    expect(st.strat.phases).toHaveLength(1);
    for (let i = 0; i < LIMITS.phases + 2; i++) st.addPhase();
    expect(st.strat.phases).toHaveLength(LIMITS.phases);
    expect(notices.at(-1)).toMatch(/at most/);
    st.showPhase(99);
    expect(st.phase).toBe(LIMITS.phases - 1);
  });

  it('selects items, assigns them, and forgets the selection on another floor', () => {
    const { st } = editor();
    const u = st.items.find(i => i.k === 'util')!;
    st.select(u.id);
    expect(st.selected).toBe(u.id);
    st.select('missing');
    expect(st.selected).toBeNull();
    st.select(u.id);
    st.assign(u.id, null);
    expect(st.item(u.id)!.p).toBeNull();
    const o = st.items.find(i => i.k === 'op')!;
    st.assign(o.id, 3);
    expect(st.item(o.id)!.p).toBe(0);
    st.remove(u.id);
    expect(st.selected).toBeNull();
    st.remove('missing');
    st.select(o.id);
    st.showFloor('1F');
    expect(st.selected).toBeNull();
    st.showFloor('9F');
    expect(st.floor.name).toBe('1F');
  });

  it('shows a drag at once and keeps it as one undo step', () => {
    const { st, seen } = editor();
    const o = st.items.find(i => i.k === 'op')!;
    st.beginEdit();
    st.replace({ ...o, at: [0.1, 0.1] } as typeof o);
    st.replace({ ...o, at: [0.2, 0.2] } as typeof o);
    st.endEdit(['items']);
    expect(seen).toContain('moved');
    expect(st.item(o.id)).toMatchObject({ at: [0.2, 0.2] });
    st.undo();
    expect(st.item(o.id)).toMatchObject({ at: OFFICE });
    st.replace({ ...o, id: 'missing' });
  });

  it('caps the items in a phase', () => {
    const { st, notices } = editor();
    for (let i = st.items.length; i < LIMITS.items; i++) st.placeUtility([0.5, 0.5]);
    expect(st.items).toHaveLength(LIMITS.items);
    st.placeUtility([0.5, 0.5]);
    expect(st.items).toHaveLength(LIMITS.items);
    expect(notices.at(-1)).toMatch(/at most/);
  });

  it('changes nothing when read-only', () => {
    const { st } = editor(true);
    const before = JSON.stringify(st.strat);
    st.placeOperator(TUCK);
    st.placeUtility(TUCK);
    st.setName('x');
    st.addRoutePoint(TUCK);
    st.addPhase();
    st.beginEdit();
    st.replace({ ...st.items[0], id: st.items[0].id, floor: '1F' });
    st.endEdit();
    expect(JSON.stringify(st.strat)).toBe(before);
    expect(st.canUndo).toBe(false);
  });

  it('switches tools and utility kinds', () => {
    const { st, seen } = editor();
    st.setTool('select');
    expect(seen).not.toContain('tool');
    st.setTool('util');
    st.setUtil('shield');
    expect(st.util).toBe('shield');
    expect(seen.filter(t => t === 'tool')).toHaveLength(2);
  });
});

describe('autosave', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('saves a moment after the last change, and at once on flush', () => {
    const store = new LocalStratStore(new MemoryStorage());
    const save = vi.spyOn(store, 'save');
    const { st } = editor(false, store);
    st.placeOperator(TUCK);
    st.placeUtility(TUCK);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SAVE_DELAY);
    expect(save).toHaveBeenCalledTimes(1);
    st.placeUtility(OFFICE);
    st.dispose();
    expect(save).toHaveBeenCalledTimes(2);
    expect(store.get(st.strat.id)!.phases[0].items).toHaveLength(6);  // player 1's operator moved; two gadgets added
  });

  it('never saves a read-only strat, and says when saving fails', () => {
    const store: StratRepository = { list: () => [], get: () => undefined, save: vi.fn(() => false), remove: () => true };
    const ro = editor(true, store);
    ro.st.setName('x');
    vi.runAllTimers();
    expect(store.save).not.toHaveBeenCalled();
    const { st, notices } = editor(false, store);
    st.placeUtility(TUCK);
    vi.runAllTimers();
    expect(notices.at(-1)).toMatch(/Couldn't save/);
  });

  it('opens a strat with no site on the floor of its first item', () => {
    const s = createStrat('border', 'atk', null);
    s.phases[0].items.push({ id: 'a', k: 'op', p: 0, at: [0.5, 0.5], floor: '1F' });
    expect(new EditorState(s).floor.name).toBe('1F');
  });
});
