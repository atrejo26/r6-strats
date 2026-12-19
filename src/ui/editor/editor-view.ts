// The editor screen: puts the board, tabs, header and panels together around one EditorState,
// and passes key presses to the shortcuts. A shared strat opens read-only, with nothing saved
// until "Save to my strats".
import { handleKey } from '../../editor/keys';
import { EditorState } from '../../editor/state';
import { copyStrat, type Strat } from '../../model/strat';
import type { Component } from '../component';
import { clear, h } from '../dom';
import { View, type Services } from '../view';
import { Board } from './board';
import { CommsPanel, NotesField, StaleNote } from './comms-panel';
import { Header } from './header';
import { Inspector } from './inspector';
import { PlayersPanel } from './players-panel';
import { RefPanel } from './ref-panel';
import { FloorTabs, PhaseTabs } from './tabs';
import { ToolsPanel } from './tools-panel';
import { VideosPanel } from './videos-panel';

const CREDIT = "Floor art: R6Calls, built on Ubisoft's maps. Callouts: Paltry's call sheets via R6 Callout Drill.";

export class EditorView extends View {
  readonly el: HTMLElement;
  readonly state: EditorState;
  private readonly parts: Component<Element>[];
  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  private readonly onHide = () => this.state.flush();

  constructor(strat: Strat, services: Services, readonly = false) {
    super(services);
    this.state = new EditorState(strat, { readonly, repository: services.repository });
    const st = this.state;
    const board = new Board(st);
    const header = new Header(st, services, () => this.saveCopy());
    const floors = new FloorTabs(st), phases = new PhaseTabs(st);
    const host = new URL(services.pageUrl()).hostname;
    const players = new PlayersPanel(st), inspector = new Inspector(st, host), comms = new CommsPanel(st, services);
    const videos = new VideosPanel(st, host), ref = new RefPanel(st, services.assets);
    const notes = new NotesField(st), stale = new StaleNote(st);
    const tools = readonly ? null : new ToolsPanel(st);
    this.parts = [board, header, floors, phases, players, inspector, comms, videos, ref, notes, stale, ...(tools ? [tools] : [])];
    this.own(st.events.on('notice', msg => msg && services.notify(msg)));
    // a teammate's change to this strat: offer it (edits here after that go to a copy, see TeamBook)
    const teamNote = h('p', { class: 'team-note', id: 'team-note', hidden: true });
    this.own(services.team.on(e => {
      if (e.kind !== 'changed' || !e.ids.includes(st.strat.id) || readonly) return;
      clear(teamNote, 'A teammate changed this strat. ', h('button', { class: 'small', id: 'load-theirs', onclick: () => { st.flush(); services.nav.edit(st.strat.id); } }, 'Load their version'));
      teamNote.hidden = false;
    }));

    this.el = h('div', { class: 'editor' },
      header.el,
      h('main', { class: 'editor-main' },
        h('section', { class: 'board-col' },
          h('div', { class: 'board-top' }, floors.el, phases.el),
          board.el, board.readout,
          ref.el,
          h('p', { class: 'credit' }, CREDIT)),
        h('aside', { class: 'panel' },
          readonly ? h('p', { class: 'banner' }, 'A shared strat. Nothing is saved until you save it to your strats.') : null,
          !readonly && services.team.has(strat.id) ? h('p', { class: 'team-tag' }, `In the team book: ${services.team.name}. Teammates see your changes.`) : null,
          teamNote,
          stale.el,
          h('h2', {}, 'Players'), players.el,
          tools?.el ?? null,
          inspector.el,
          comms.el,
          videos.el,
          h('h2', {}, 'Notes'), notes.el)));
  }

  get title(): string {
    return `${this.state.strat.name} · R6 Strats`;
  }

  mounted(): void {
    for (const p of this.parts) p.render();
    document.addEventListener('keydown', this.onKey);
    window.addEventListener('pagehide', this.onHide);
    document.addEventListener('visibilitychange', this.onHide);
  }

  dispose(): void {
    document.removeEventListener('keydown', this.onKey);
    window.removeEventListener('pagehide', this.onHide);
    document.removeEventListener('visibilitychange', this.onHide);
    for (const p of this.parts) p.dispose();
    super.dispose();
    this.state.dispose();
  }

  private saveCopy(): void {
    const copy = copyStrat(this.state.strat as Strat);
    if (!this.services.repository.save(copy)) { this.services.notify("Couldn't save in this browser."); return; }
    this.services.notify('Saved to your strats.');
    this.services.nav.edit(copy.id);
  }

  private key(e: KeyboardEvent): void {
    if (document.querySelector('dialog[open]')) return;
    const target = e.target as HTMLElement;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable;
    if (handleKey(this.state, { key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey, typing })) e.preventDefault();
  }
}
