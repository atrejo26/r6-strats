// The editor's tools. Each one says what a press on the board does; the board asks the current
// tool and never switches on which one it is, so a new tool is one class here and its entry in
// TOOLS (tests/unit/tools.test.ts holds every tool to the same contract).
import type { Pt } from '../data/maps';
import { kindOf } from '../model/kinds';
import type { Item } from '../model/strat';
import type { EditorState } from './state';

/** A drag that a press started: moved with the pointer, then ended or cancelled. */
export interface Drag {
  move(at: Pt): void;
  end(): void;
}

/** What a press asks the board to do next: follow a drag, pan the view, or nothing. */
export type PressResult = Drag | 'pan' | null;

export abstract class Tool {
  abstract readonly id: string;
  abstract readonly label: string;
  /** Its keyboard shortcut, one letter. */
  abstract readonly key: string;
  protected abstract readonly help: string;
  /** Whether the tool needs the note text box, the utility kinds, or the video link box. */
  readonly takesText: boolean = false;
  readonly takesUtility: boolean = false;
  readonly takesVideo: boolean = false;
  /** Whether a press on an item picks the item (rather than placing at the point). */
  readonly picksItems: boolean = false;

  /** A press on the board at `at` (floor coordinates), on the item `hit` if any. */
  abstract press(state: EditorState, at: Pt, hit: string | null): PressResult;

  /** The line of help shown under the tools. */
  hint(_state: EditorState): string {
    return this.help;
  }
}

/** Moves an item with the pointer; the whole drag is one undo step, and a click without moving is none. */
export class MoveDrag implements Drag {
  private readonly orig: Item;
  private moved = false;

  constructor(private readonly state: EditorState, id: string, private readonly start: Pt) {
    this.orig = structuredClone(state.item(id)!);
    state.beginEdit();
  }

  move([x, y]: Pt): void {
    const dx = x - this.start[0], dy = y - this.start[1];
    const { w, h } = this.state.floor;
    if (!this.moved && Math.hypot(dx * w, dy * h) < 2) return;  // a click, not a drag
    this.moved = true;
    this.state.replace(kindOf(this.orig).moved(this.orig, dx, dy));
  }

  end(): void {
    this.state.endEdit(['items', 'selection']);
  }
}

export class SelectTool extends Tool {
  readonly id = 'select';
  readonly label = 'Select';
  readonly key = 'V';
  readonly picksItems = true;
  protected readonly help = 'Click an item to select it, drag to move it. Drag empty space to pan.';

  press(state: EditorState, at: Pt, hit: string | null): PressResult {
    state.select(hit);
    if (!hit) return 'pan';
    return state.readonly ? null : new MoveDrag(state, hit, at);
  }
}

export class OperatorTool extends Tool {
  readonly id = 'op';
  readonly label = 'Operator';
  readonly key = 'O';
  protected readonly help = "Click to place the selected player's operator. One per player per phase.";

  press(state: EditorState, at: Pt): PressResult {
    state.placeOperator(at);
    return null;
  }
}

export class RouteTool extends Tool {
  readonly id = 'route';
  readonly label = 'Route';
  readonly key = 'R';
  protected readonly help = 'Click to add points. Enter or double-click finishes, Esc cancels.';

  press(state: EditorState, at: Pt): PressResult {
    state.addRoutePoint(at);
    return null;
  }

  hint(state: EditorState): string {
    const n = state.draft?.length ?? 0;
    return n ? `${n} point${n > 1 ? 's' : ''}. Enter or double-click to finish.` : this.help;
  }
}

export class UtilityTool extends Tool {
  readonly id = 'util';
  readonly label = 'Utility';
  readonly key = 'U';
  readonly takesUtility = true;
  protected readonly help = 'Pick a kind, then click to place it.';

  press(state: EditorState, at: Pt): PressResult {
    state.placeUtility(at);
    return null;
  }
}

export class NoteTool extends Tool {
  readonly id = 'note';
  readonly label = 'Note';
  readonly key = 'N';
  readonly takesText = true;
  protected readonly help = 'Type the note, then click where it goes.';

  press(state: EditorState, at: Pt): PressResult {
    state.placeNote(at);
    return null;
  }
}

export class VideoTool extends Tool {
  readonly id = 'video';
  readonly label = 'Video';
  readonly key = 'C';
  readonly takesVideo = true;
  protected readonly help = 'Paste a clip or VOD link (and a title), then click where it shows something.';

  press(state: EditorState, at: Pt): PressResult {
    state.placeVideo(at);
    return null;
  }
}

export class EraseTool extends Tool {
  readonly id = 'erase';
  readonly label = 'Erase';
  readonly key = 'E';
  readonly picksItems = true;
  protected readonly help = 'Click an item to delete it.';

  press(state: EditorState, _at: Pt, hit: string | null): PressResult {
    if (hit) state.remove(hit);
    return null;
  }
}

/** Every tool, in the order the toolbar shows them. */
export const TOOLS: readonly Tool[] = [new SelectTool(), new OperatorTool(), new RouteTool(), new UtilityTool(), new NoteTool(), new VideoTool(), new EraseTool()];

const SELECT = TOOLS[0];

/** The tool a press uses: the chosen one, or Select on a read-only strat. */
export function activeTool(state: EditorState): Tool {
  return state.readonly ? SELECT : TOOLS.find(t => t.id === state.tool) ?? SELECT;
}
