// A part of a page: it owns one element, draws it in render(), and stops listening when
// disposed. Parts of the editor listen to the EditorState topics they show.
import type { EditorState, Topic } from '../editor/state';

export abstract class Component<E extends Element = HTMLElement> {
  private readonly stops: (() => void)[] = [];

  constructor(readonly el: E) {}

  /** Draws the part from the current state. */
  abstract render(): void;

  /** Remembers something to undo on dispose (a listener, an observer). */
  protected own(stop: () => void): void {
    this.stops.push(stop);
  }

  dispose(): void {
    for (const stop of this.stops.splice(0)) stop();
  }
}

/** A part of the editor, redrawn when any of its topics change. */
export abstract class EditorPart<E extends Element = HTMLElement> extends Component<E> {
  constructor(protected readonly state: EditorState, el: E, topics: readonly Topic[]) {
    super(el);
    if (topics.length) this.own(state.events.on(topics, () => this.render()));
  }
}

/**
 * Binds a text field to the state: typing changes the strat as you go, and the whole edit is
 * one undo step (taken when the field gets focus, kept when it loses it).
 */
export function bindEdit(state: EditorState, el: HTMLInputElement | HTMLTextAreaElement, apply: (v: string) => void): void {
  el.addEventListener('focus', () => state.beginEdit());
  el.addEventListener('input', () => apply(el.value));
  el.addEventListener('blur', () => state.endEdit());
}
