// Building DOM without HTML strings: text is always text. This is the only file that creates
// elements from tag names, and it refuses the properties that would run or inject markup
// (tests/unit/dom-rules.test.ts and the structure test hold the rest of the code to that).
type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

const PROPERTIES = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'readOnly']);
const REFUSED = new Set(['innerhtml', 'outerhtml', 'srcdoc', 'style']);
const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction']);

/** Whether a URL is safe to put in href or src: no script or data URLs, except data:image. */
export function safeUrl(v: string): boolean {
  const t = v.trim().toLowerCase().replace(/[\u0000-\u0020]/g, '');
  return !/^(javascript|vbscript|data):/.test(t) || t.startsWith('data:image/');
}

function apply(el: Element, props: Props): void {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    const key = k.toLowerCase();
    if (REFUSED.has(key)) throw new Error(`dom: ${k} is not allowed; build children or use a class`);
    if (key.startsWith('on')) {
      if (typeof v !== 'function') throw new Error(`dom: ${k} needs a function, not a string`);
      el.addEventListener(key.slice(2), v as EventListener);
    } else if (k === 'class') el.setAttribute('class', String(v));
    else if (k === 'text') el.textContent = String(v);
    else if (PROPERTIES.has(k)) (el as unknown as Record<string, unknown>)[k] = v;
    else {
      if (URL_ATTRS.has(key) && !safeUrl(String(v))) throw new Error(`dom: refused URL in ${k}`);
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
}

function append(el: Element, kids: (Child | Child[])[]): void {
  for (const k of kids.flat()) {
    if (k === null || k === undefined || k === false) continue;
    el.append(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  apply(el, props);
  append(el, kids);
  return el;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function s<K extends keyof SVGElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Child | Child[])[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  apply(el, props);
  append(el, kids);
  return el;
}

/** Replaces an element's children. */
export function clear(el: Element, ...kids: (Child | Child[])[]): void {
  el.replaceChildren();
  append(el, kids);
}

/** A coloured dot, for a player or the team. */
export function dot(color: string): HTMLElement {
  const el = h('i', { class: 'dot' });
  el.style.background = color;
  return el;
}

let toastTimer = 0;

/** A short message at the foot of the screen, read out by screen readers. */
export function toast(msg: string): void {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el?.classList.remove('show'), 2600);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Saves a blob as a file. */
export function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** A name made safe for a file name. */
export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'strat';
}
