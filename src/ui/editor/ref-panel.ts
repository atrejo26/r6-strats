// The slide a phase was imported from, under the board: the old drawing to redraw on the map.
// The picture is kept on the device that imported it, so elsewhere this says so instead.
import type { EditorState } from '../../editor/state';
import type { AssetStore } from '../../model/assets';
import { EditorPart } from '../component';
import { clear, h } from '../dom';
import { imageUrlOf } from '../images';

export class RefPanel extends EditorPart {
  private url: string | null = null;
  private shown: string | undefined;
  private hidden = false;

  constructor(state: EditorState, private readonly assets: AssetStore) {
    super(state, h('section', { class: 'ref', id: 'ref' }), ['phase', 'phases', 'history']);
    this.own(() => this.release());
  }

  render(): void {
    const ref = this.state.currentPhase.ref;
    this.el.hidden = !ref;
    if (ref === this.shown) return;
    this.shown = ref;
    this.release();
    if (!ref) { clear(this.el); return; }
    void this.assets.get(ref).then(img => {
      if (this.shown !== ref) return;  // the phase changed while it loaded
      const toggle = h('button', { class: 'small', onclick: () => { this.hidden = !this.hidden; this.show(pic, toggle); } });
      let pic: HTMLElement;
      if (img) {
        this.url = imageUrlOf(img);
        pic = h('img', { src: this.url, alt: `The slide ${this.state.currentPhase.name} was imported from` });
      } else {
        pic = h('p', { class: 'empty' }, 'The slide this phase was imported from is kept on the device that imported it.');
      }
      clear(this.el, h('div', { class: 'ref-head' }, h('h2', {}, 'From your slides'), toggle), pic);
      this.show(pic, toggle);
    });
  }

  private show(pic: HTMLElement, toggle: HTMLElement): void {
    pic.hidden = this.hidden;
    toggle.textContent = this.hidden ? 'Show' : 'Hide';
  }

  private release(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
}
