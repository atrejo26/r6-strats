// A modal dialog, closed by its button or Esc, and taken off the page when closed.
import { h } from './dom';

export function showDialog(id: string, title: string, ...body: Node[]): HTMLDialogElement {
  const dlg = h('dialog', { class: 'dialog', id, 'aria-label': title },
    h('h2', {}, title), ...body,
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => dlg.close() }, 'Done')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
