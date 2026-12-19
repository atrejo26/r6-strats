// Every tool answers the same questions; then what each one does with a press.
import { describe, expect, it } from 'vitest';
import { EditorState } from '../../src/editor/state';
import { activeTool, MoveDrag, TOOLS } from '../../src/editor/tools';
import { ARCHIVES, OFFICE, sample, TUCK } from './helpers';

const fresh = (readonly = false) => new EditorState(sample(), { readonly });

describe('every tool', () => {
  it('has its own id and shortcut', () => {
    expect(new Set(TOOLS.map(t => t.id)).size).toBe(TOOLS.length);
    expect(new Set(TOOLS.map(t => t.key)).size).toBe(TOOLS.length);
    for (const t of TOOLS) {
      expect(t.key).toMatch(/^[A-Z]$/);
      expect(t.label).toBeTruthy();
      expect(t.hint(fresh())).toBeTruthy();
    }
  });

  it('handles a press on empty floor and on an item without throwing', () => {
    for (const t of TOOLS) {
      const st = fresh();
      st.setNoteText('x');
      expect(() => t.press(st, TUCK, null)).not.toThrow();
      expect(() => t.press(st, TUCK, st.items[0].id)).not.toThrow();
    }
  });
});

describe('what each tool does', () => {
  const tool = (id: string) => TOOLS.find(t => t.id === id)!;

  it('Select picks an item and drags it, or pans on empty floor', () => {
    const st = fresh();
    const id = st.items[0].id;
    const drag = tool('select').press(st, OFFICE, id);
    expect(st.selected).toBe(id);
    expect(drag).toBeInstanceOf(MoveDrag);
    expect(tool('select').press(st, [0.01, 0.01], null)).toBe('pan');
    expect(st.selected).toBeNull();
    expect(tool('select').press(fresh(true), OFFICE, id)).toBeNull();
  });

  it('a drag moves the item as one undo step; a click without moving is none', () => {
    const st = fresh();
    const id = st.items[0].id;
    const drag = new MoveDrag(st, id, OFFICE);
    drag.move([OFFICE[0] + 0.0001, OFFICE[1]]);  // under 2 pixels: still a click
    drag.end();
    expect(st.canUndo).toBe(false);
    const real = new MoveDrag(st, id, OFFICE);
    real.move(ARCHIVES);
    real.end();
    expect(st.item(id)).toMatchObject({ at: ARCHIVES });
    st.undo();
    expect(st.item(id)).toMatchObject({ at: OFFICE });
  });

  it('Operator, Utility and Note place at the point; Route adds a point', () => {
    const st = fresh();
    st.showPlayer(4);
    tool('op').press(st, TUCK, null);
    tool('util').press(st, TUCK, null);
    st.setNoteText('hi');
    tool('note').press(st, TUCK, null);
    expect(st.items.slice(-3).map(i => i.k)).toEqual(['op', 'util', 'note']);
    tool('route').press(st, TUCK, null);
    expect(st.draft).toHaveLength(1);
    expect(tool('route').hint(st)).toMatch(/^1 point\./);
    tool('route').press(st, OFFICE, null);
    expect(tool('route').hint(st)).toMatch(/^2 points/);
  });

  it('Erase deletes what it is pressed on', () => {
    const st = fresh();
    const id = st.items[0].id;
    tool('erase').press(st, OFFICE, id);
    expect(st.item(id)).toBeUndefined();
  });

  it('a read-only strat always uses Select', () => {
    const st = fresh(true);
    st.setTool('erase');
    expect(activeTool(st).id).toBe('select');
    const rw = fresh();
    rw.setTool('route');
    expect(activeTool(rw).id).toBe('route');
    rw.setTool('nothing');
    expect(activeTool(rw).id).toBe('select');
  });
});
