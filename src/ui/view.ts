// A whole screen: the library, or the editor. The app shows one View at a time and disposes it
// before showing the next. Views never import each other: they move between screens through the
// Navigator they're given, so only the app knows about addresses (tests/unit/structure.test.ts).
import type { Appearance } from '../model/appearance';
import type { AssetStore } from '../model/assets';
import type { StratRepository } from '../model/store';
import type { Strat } from '../model/strat';
import type { TeamBook } from '../model/team';

export interface Navigator {
  library(): void;
  edit(id: string): void;
  /** Shows a strat that isn't saved (from a pasted link) read-only. */
  preview(s: Strat): void;
  /** The team strat book screen. */
  team(): void;
}

/** What a view is given: where strats and pictures are kept, how to move between screens, how to tell the person something. */
export interface Services {
  repository: StratRepository;
  /** The team strat book (connected or not). The repository already routes team strats to it. */
  team: TeamBook;
  /** Pictures kept on this device (from imported slides). */
  assets: AssetStore;
  /** Light or dark, as the person picked. */
  appearance: Appearance;
  nav: Navigator;
  notify(message: string): void;
  /** The page's address without the #, for share links. */
  pageUrl(): string;
}

export abstract class View {
  abstract readonly el: HTMLElement;
  /** The browser tab's title. */
  abstract readonly title: string;
  private readonly stops: (() => void)[] = [];

  constructor(protected readonly services: Services) {}

  /** Called once the view is on the page. */
  mounted(): void {}

  /** Remembers something to undo on dispose. */
  protected own(stop: () => void): void {
    this.stops.push(stop);
  }

  /** Called before the view is taken off the page: save, stop listening. */
  dispose(): void {
    for (const stop of this.stops.splice(0)) stop();
  }
}
