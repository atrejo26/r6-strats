// The list of saved strats, grouped by map, with the form for a new one.
import { MAPS, getMap } from '../data/maps';
import type { Side } from '../data/catalog';
import { copyStrat, createStrat, sanitize, type Strat } from '../model/strat';
import { decode, LINK_PREFIX } from '../model/share';
import type { Store } from '../model/store';
import { clear, h, toast } from './dom';

export interface LibraryActions {
  open(id: string): void;
  preview(s: Strat): void;
}

const fmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function library(store: Store, act: LibraryActions): HTMLElement {
  let side: Side = 'atk';
  const mapSel = h('select', { id: 'new-map', 'aria-label': 'Map' }, MAPS.map(m => h('option', { value: m.id }, m.name)));
  const siteSel = h('select', { id: 'new-site', 'aria-label': 'Site' });
  const fillSites = () => {
    const m = getMap(mapSel.value)!;
    clear(siteSel, h('option', { value: '' }, 'Any site'), m.sites.map(s => h('option', { value: s.id }, `${s.floor} ${s.name}`)));
  };
  mapSel.addEventListener('change', fillSites);
  fillSites();
  const sideBtns = (['atk', 'def'] as Side[]).map(sd => h('button', {
    'data-side': sd, 'aria-pressed': String(sd === side), onclick: () => {
      side = sd;
      sideBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.side === side)));
    },
  }, sd === 'atk' ? 'Attack' : 'Defence'));
  const nameInput = h('input', { id: 'new-name', placeholder: 'Name (optional)', maxlength: 80 });
  const create = () => {
    const st = createStrat(mapSel.value, side, siteSel.value || null, nameInput.value.trim());
    store.save(st);
    act.open(st.id);
  };

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', id: 'import-file', hidden: true, onchange: async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) { toast('That file is too large to be a strat.'); return; }
    try {
      const st = sanitize(JSON.parse(await file.text()));
      if (!st) throw new Error('not a strat');
      const copy = store.get(st.id) ? copyStrat(st) : st;
      store.save(copy);
      act.open(copy.id);
    } catch {
      toast("That file isn't a strat this app can read.");
    }
    fileInput.value = '';
  } });
  const linkInput = h('input', { id: 'import-link', placeholder: 'Paste a shared link', 'aria-label': 'Shared link' });
  const openLink = () => {
    const v = linkInput.value.trim();
    const i = v.indexOf('#' + LINK_PREFIX);
    const st = decode(i >= 0 ? v.slice(i + 1 + LINK_PREFIX.length) : v.startsWith(LINK_PREFIX) ? v.slice(LINK_PREFIX.length) : v);
    if (st) act.preview(st); else toast("That link doesn't hold a strat.");
  };

  const list = h('div', { class: 'lib-list', id: 'lib-list' });
  const render = () => {
    const all = store.list();
    if (!all.length) {
      clear(list, h('div', { class: 'empty-state' },
        h('h2', {}, 'No strats yet'),
        h('p', {}, 'Start one above. Every operator, route and gadget you place is named by its callout, so the strat also reads as comms.')));
      return;
    }
    clear(list, MAPS.filter(m => all.some(s => s.map === m.id)).map(m => h('section', { class: 'lib-map' },
      h('h2', {}, m.name),
      h('ul', {}, all.filter(s => s.map === m.id).map(s => {
        const site = m.sites.find(x => x.id === s.site);
        let armed = false;
        const del = h('button', { class: 'small danger', onclick: () => {
          if (!armed) { armed = true; del.textContent = 'Delete?'; setTimeout(() => { armed = false; del.textContent = 'Delete'; }, 3000); return; }
          store.remove(s.id);
          render();
        } }, 'Delete');
        return h('li', { 'data-id': s.id },
          h('button', { class: 'lib-open', onclick: () => act.open(s.id) },
            h('strong', {}, s.name),
            h('span', {}, `${s.side === 'atk' ? 'Attack' : 'Defence'}${site ? ` · ${site.floor} ${site.name}` : ''} · ${s.phases.length} phase${s.phases.length > 1 ? 's' : ''} · ${fmt.format(s.updated)}`)),
          h('div', { class: 'lib-actions' },
            h('button', { class: 'small', onclick: () => { const c = copyStrat(s, `${s.name} (copy)`); store.save(c); render(); } }, 'Duplicate'),
            del));
      })))));
  };
  render();

  return h('div', { class: 'library' },
    h('header', { class: 'lib-head band' },
      h('h1', {}, 'R6 Strats'),
      h('p', { class: 'lede' }, 'Plan strats on maps that know their callouts. Saved in this browser; share by link or file.')),
    h('section', { class: 'new band' },
      h('h2', {}, 'New strat'),
      h('div', { class: 'new-row' },
        h('label', { class: 'field' }, h('span', {}, 'Map'), mapSel),
        h('div', { class: 'field' }, h('span', {}, 'Side'), h('div', { class: 'seg' }, sideBtns)),
        h('label', { class: 'field' }, h('span', {}, 'Site'), siteSel),
        h('label', { class: 'field grow' }, h('span', {}, 'Name'), nameInput),
        h('button', { class: 'primary', id: 'create', onclick: create }, 'Create')),
      h('div', { class: 'import-row' },
        h('button', { onclick: () => fileInput.click() }, 'Open a file'), fileInput,
        linkInput, h('button', { id: 'open-link', onclick: openLink }, 'Open link'))),
    h('div', { class: 'band' }, list),
    h('footer', { class: 'band foot' },
      "Floor art: R6Calls (r6calls.com), built on Ubisoft's maps. Callouts: Paltry's R6 Map Call Sheets via R6 Callout Drill. Unofficial fan project."));
}
