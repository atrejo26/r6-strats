// Keyboard shortcuts, as a function of the key and the editor state, so they're tested without a
// browser. The page passes each key press in and stops the browser's default when it's used.
import type { EditorState } from './state';
import { TOOLS } from './tools';

export interface KeyPress {
  key: string;
  ctrl: boolean;   // Ctrl, or Cmd on a Mac
  shift: boolean;
  alt: boolean;
  /** Whether a text field has focus: then only undo and redo are ours. */
  typing: boolean;
}

/** Acts on a key press; true when it was a shortcut. */
export function handleKey(state: EditorState, k: KeyPress): boolean {
  const key = k.key.toLowerCase();
  if (k.ctrl && !k.alt && (key === 'z' || key === 'y') && !k.typing) {
    if (key === 'y' || k.shift) state.redo(); else state.undo();
    return true;
  }
  if (k.typing || k.ctrl || k.alt) return false;
  if (key === 'escape') {
    if (state.draft) state.cancelDraft();
    else if (state.selected) state.select(null);
    else return false;
    return true;
  }
  if (key === 'enter' && state.draft) { state.finishDraft(); return true; }
  if ((key === 'delete' || key === 'backspace') && state.selected && !state.readonly) { state.remove(state.selected); return true; }
  if (/^[1-5]$/.test(key)) { state.showPlayer(Number(key) - 1); return true; }
  if (key === 't') { state.showPlayer(null); return true; }
  const tool = TOOLS.find(t => t.key.toLowerCase() === key);
  if (tool && !state.readonly) { state.setTool(tool.id); return true; }
  return false;
}
