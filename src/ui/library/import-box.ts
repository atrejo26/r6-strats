// Opening a strat from a file, or from a pasted share link. Both go through their codec, which
// caps the size and validates what it reads.
import { FileCodec, LinkCodec } from '../../model/codecs';
import type { Strat } from '../../model/strat';
import { Component } from '../component';
import { h } from '../dom';

export interface ImportActions {
  opened(s: Strat): void;
  previewed(s: Strat): void;
  failed(message: string): void;
}

export class ImportBox extends Component {
  private readonly files = new FileCodec();
  private readonly links = new LinkCodec();

  constructor(private readonly act: ImportActions) {
    super(h('div', { class: 'import-row' }));
    const file = h('input', { type: 'file', accept: '.json,application/json', id: 'import-file', hidden: true });
    file.addEventListener('change', () => { void this.readFile(file); });
    const link = h('input', { id: 'import-link', placeholder: 'Paste a shared link', 'aria-label': 'Shared link' });
    const open = () => {
      const s = this.links.decode(LinkCodec.dataOf(link.value));
      if (s) act.previewed(s); else act.failed("That link doesn't hold a strat.");
    };
    link.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    this.el.append(h('button', { onclick: () => file.click() }, 'Open a file'), file, link, h('button', { id: 'open-link', onclick: open }, 'Open link'));
  }

  render(): void {}

  private async readFile(input: HTMLInputElement): Promise<void> {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > FileCodec.MAX_BYTES) { this.act.failed('That file is too large to be a strat.'); return; }
    const s = this.files.decode(await f.text());
    if (s) this.act.opened(s); else this.act.failed("That file isn't a strat this app can read.");
  }
}
