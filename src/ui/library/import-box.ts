// Bringing strats in: strat files and backups (.json), slide decks (.pptx: Google Slides, PowerPoint,
// Keynote), screenshots of old strats, and pasted share links. Every way in goes through its reader,
// which caps the size first and validates what it reads; decks and pictures are checked by the
// person (previewImport) before anything is saved.
import { IMAGE_LIMITS, type AssetStore } from '../../model/assets';
import { BookCodec, LinkCodec } from '../../model/codecs';
import { DECK_LIMITS, readDeck, type Deck, type SlideImage } from '../../model/pptx';
import { buildStrats, deckFromImages, planImport } from '../../model/slide-import';
import type { Strat } from '../../model/strat';
import { Component } from '../component';
import { h } from '../dom';
import { shrinkImage } from '../images';
import { previewImport } from './import-preview';

export interface ImportActions {
  /** One strat file: open it. */
  opened(s: Strat): void;
  /** A pasted link: show it read-only. */
  previewed(s: Strat): void;
  /** Several strats (a backup, a deck): keep them all. */
  saved(strats: Strat[]): void;
  failed(message: string): void;
}

const MAX_FILES = 50;
const ACCEPT = ['.json', 'application/json', '.pptx', ...IMAGE_LIMITS.types].join(',');

export class ImportBox extends Component {
  private readonly book = new BookCodec();
  private readonly links = new LinkCodec();

  constructor(private readonly act: ImportActions, private readonly assets: AssetStore) {
    super(h('div', { class: 'import' }));
    const file = h('input', { type: 'file', accept: ACCEPT, multiple: true, id: 'import-file', hidden: true });
    file.addEventListener('change', () => { void this.readFiles(file); });
    const link = h('input', { id: 'import-link', placeholder: 'Paste a shared link', 'aria-label': 'Shared link' });
    const open = () => {
      const s = this.links.decode(LinkCodec.dataOf(link.value));
      if (s) act.previewed(s); else act.failed("That link doesn't hold a strat.");
    };
    link.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    this.el.append(
      h('div', { class: 'import-row' }, h('button', { id: 'import', onclick: () => file.click() }, 'Import strats'), file, link, h('button', { id: 'open-link', onclick: open }, 'Open link')),
      h('p', { class: 'hint' }, 'Import strat files and backups (.json), slide decks (.pptx: in Google Slides, File → Download → Microsoft PowerPoint), or screenshots. Decks are checked with you before anything is saved.'));
  }

  render(): void {}

  private async readFiles(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])].slice(0, MAX_FILES);
    input.value = '';
    const strats: Strat[] = [], problems: string[] = [], images: SlideImage[] = [];
    for (const f of files) {
      const ext = f.name.toLowerCase().split('.').pop() ?? '';
      if (ext === 'json' || f.type === 'application/json') {
        const got = f.size <= BookCodec.MAX_BYTES ? this.book.decode(await f.text()) : [];
        if (got.length) strats.push(...got); else problems.push(`${f.name} isn't a strat this app can read.`);
      } else if (ext === 'pptx') {
        const deck = f.size <= DECK_LIMITS.file ? readDeck(new Uint8Array(await f.arrayBuffer())) : null;
        if (deck?.slides.length) strats.push(...await this.fromDeck(deck, f.name));
        else problems.push(`${f.name} couldn't be read as a slide deck${f.size > DECK_LIMITS.file ? ' (too large)' : ''}.`);
      } else if ((IMAGE_LIMITS.types as readonly string[]).includes(f.type) && f.size <= DECK_LIMITS.image) {
        images.push({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
      } else if (['key', 'odp', 'pdf', 'ppt'].includes(ext)) {
        problems.push(`${f.name}: save it as PowerPoint (.pptx) first, then import that.`);
      } else {
        problems.push(`${f.name} isn't a strat file, slide deck or picture.`);
      }
    }
    if (images.length) strats.push(...await this.fromDeck(deckFromImages(images), images.length === 1 ? images[0].name : `${images.length} pictures`));
    if (problems.length) this.act.failed(problems.join(' '));
    const single = files.length === 1 && strats.length === 1 && /\.json$/i.test(files[0].name);
    if (single) this.act.opened(strats[0]);
    else if (strats.length) this.act.saved(strats);
  }

  /** Asks the person to check the plan, keeps the pictures of the slides imported, then makes the strats. */
  private async fromDeck(deck: Deck, name: string): Promise<Strat[]> {
    const plan = await previewImport(deck, planImport(deck), name);
    if (!plan) return [];
    const refs = new Map<number, string>();
    const wanted = new Set(plan.filter(p => p.include).flatMap(p => p.slides));
    for (const s of deck.slides) {
      if (!wanted.has(s.n) || !s.image) continue;
      const small = await shrinkImage(s.image);
      const id = small && await this.assets.put(small);
      if (id) refs.set(s.n, id);
    }
    return buildStrats(plan, deck, refs);
  }
}
