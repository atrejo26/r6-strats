// Checking an import before anything is saved: the strats the slides were read into, each with
// its slides, first picture, and the map, side and site guessed for it, all of which can be changed.
import { getMap, MAPS } from '../../data/maps';
import type { Side } from '../../data/catalog';
import { LIMITS } from '../../model/limits';
import type { Deck } from '../../model/pptx';
import type { PlannedStrat } from '../../model/slide-import';
import { sideName } from '../../model/strat';
import { clear, h } from '../dom';
import { imageUrlOf } from '../images';

/** The plan as the person left it, or null when they cancelled. */
export function previewImport(deck: Deck, plan: PlannedStrat[], fileName: string): Promise<PlannedStrat[] | null> {
  const rows = plan.map(p => ({ ...p }));
  const urls: string[] = [];
  const byN = new Map(deck.slides.map(s => [s.n, s]));
  const count = h('span', {});
  const recount = () => { const n = rows.filter(r => r.include).length; count.textContent = `${n} strat${n === 1 ? '' : 's'}`; };

  const row = (r: PlannedStrat) => {
    const first = byN.get(r.slides[0]);
    const pic = r.slides.map(n => byN.get(n)?.image).find(Boolean);
    let thumb: HTMLElement = h('div', { class: 'thumb empty-thumb' }, 'No picture');
    if (pic) { const url = imageUrlOf(pic); urls.push(url); thumb = h('img', { class: 'thumb', src: url, alt: '' }); }
    const include = h('input', { type: 'checkbox', checked: r.include, 'aria-label': 'Import this strat', onchange: () => { r.include = include.checked; recount(); } });
    const name = h('input', { value: r.name, maxlength: LIMITS.name, 'aria-label': 'Name', oninput: () => { r.name = name.value; } });
    const site = h('select', { 'aria-label': 'Site', onchange: () => { r.site = site.value || null; } });
    const sites = () => {
      const m = getMap(r.map) ?? MAPS[0];
      if (!m.sites.some(s => s.id === r.site)) r.site = null;
      clear(site, h('option', { value: '', selected: !r.site }, 'Any site'), m.sites.map(s => h('option', { value: s.id, selected: s.id === r.site }, `${s.floor} ${s.name}`)));
    };
    const map = h('select', { 'aria-label': 'Map', onchange: () => { r.map = map.value; sites(); } }, MAPS.map(m => h('option', { value: m.id, selected: m.id === r.map }, m.name)));
    const side = h('select', { 'aria-label': 'Side', onchange: () => { r.side = side.value as Side; } },
      (['atk', 'def'] as Side[]).map(sd => h('option', { value: sd, selected: sd === r.side }, sideName(sd))));
    sites();
    const span = r.slides.length > 1 ? `Slides ${r.slides[0]}–${r.slides[r.slides.length - 1]} (${r.slides.length} phases)` : `Slide ${r.slides[0]}`;
    return h('li', { class: 'plan-row' }, thumb,
      h('div', { class: 'plan-fields' },
        h('label', { class: 'plan-name' }, include, name),
        h('div', { class: 'plan-where' }, map, side, site),
        h('span', { class: 'plan-meta' }, span, first?.lines.length ? ` · ${first.lines.slice(0, 2).join(' · ')}` : '', r.found ? '' : ' · map not found: check it')));
  };

  return new Promise(resolve => {
    let result: PlannedStrat[] | null = null;
    const dlg = h('dialog', { class: 'dialog wide', id: 'import-dialog', 'aria-label': 'Import strats' },
      h('h2', {}, `Import from ${fileName}`),
      h('p', { class: 'hint' }, 'Each slide becomes a phase, its words go in the notes, its picture is kept on this device to redraw from, and video links are added. Check the map, side and site.'),
      h('ul', { class: 'plan' }, rows.map(row)),
      h('div', { class: 'row' },
        h('button', { onclick: () => dlg.close() }, 'Cancel'),
        h('button', { class: 'primary', id: 'import-go', onclick: () => { result = rows; dlg.close(); } }, 'Import ', count)));
    recount();
    dlg.addEventListener('close', () => { dlg.remove(); urls.forEach(u => URL.revokeObjectURL(u)); resolve(result); });
    document.body.append(dlg);
    dlg.showModal();
  });
}
