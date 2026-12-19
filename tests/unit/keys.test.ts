import { describe, expect, it } from 'vitest';
import { handleKey, type KeyPress } from '../../src/editor/keys';
import { EditorState } from '../../src/editor/state';
import { OFFICE, sample, TUCK } from './helpers';

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({ key, ctrl: false, shift: false, alt: false, typing: false, ...more });

describe('keyboard shortcuts', () => {
  it('picks players and tools', () => {
    const st = new EditorState(sample());
    expect(handleKey(st, press('3'))).toBe(true);
    expect(st.player).toBe(2);
    expect(handleKey(st, press('t'))).toBe(true);
    expect(st.player).toBeNull();
    expect(handleKey(st, press('R'))).toBe(true);
    expect(st.tool).toBe('route');
    expect(handleKey(st, press('q'))).toBe(false);
  });

  it('undoes and redoes, also while typing', () => {
    const st = new EditorState(sample());
    st.placeUtility(TUCK);
    expect(handleKey(st, press('z', { ctrl: true }))).toBe(true);
    expect(st.canRedo).toBe(true);
    expect(handleKey(st, press('Z', { ctrl: true, shift: true }))).toBe(true);
    expect(handleKey(st, press('z', { ctrl: true }))).toBe(true);
    expect(handleKey(st, press('y', { ctrl: true }))).toBe(true);
    expect(st.canRedo).toBe(false);
    expect(handleKey(st, press('z', { ctrl: true, typing: true }))).toBe(false);
  });

  it('leaves keys alone while typing or with Alt', () => {
    const st = new EditorState(sample());
    expect(handleKey(st, press('3', { typing: true }))).toBe(false);
    expect(handleKey(st, press('3', { alt: true }))).toBe(false);
    expect(st.player).toBe(0);
  });

  it('finishes or cancels a route, clears the selection, deletes it', () => {
    const st = new EditorState(sample());
    st.addRoutePoint(OFFICE);
    st.addRoutePoint(TUCK);
    expect(handleKey(st, press('Enter'))).toBe(true);
    expect(st.items.at(-1)!.k).toBe('route');
    st.addRoutePoint(OFFICE);
    expect(handleKey(st, press('Escape'))).toBe(true);
    expect(st.draft).toBeNull();
    const id = st.items[0].id;
    st.select(id);
    expect(handleKey(st, press('Escape'))).toBe(true);
    expect(st.selected).toBeNull();
    expect(handleKey(st, press('Escape'))).toBe(false);
    st.select(id);
    expect(handleKey(st, press('Delete'))).toBe(true);
    expect(st.item(id)).toBeUndefined();
    expect(handleKey(st, press('Enter'))).toBe(false);
  });

  it('only moves between views on a read-only strat', () => {
    const st = new EditorState(sample(), { readonly: true });
    st.select(st.items[0].id);
    expect(handleKey(st, press('Delete'))).toBe(false);
    expect(handleKey(st, press('e'))).toBe(false);
    expect(handleKey(st, press('2'))).toBe(true);
  });
});
