// The toolbar, the utility kinds, the note text box, the video link boxes and the line of help.
import { utilityFor } from '../../data/catalog';
import type { EditorState } from '../../editor/state';
import { activeTool, TOOLS } from '../../editor/tools';
import { LIMITS } from '../../model/limits';
import { EditorPart } from '../component';
import { h } from '../dom';

export class ToolsPanel extends EditorPart {
  private readonly buttons = TOOLS.map(t => h('button', { 'data-tool': t.id, title: `${t.label} (${t.key})`, onclick: () => this.pick(t.id) }, t.label));
  private readonly utils: HTMLButtonElement[];
  private readonly palette: HTMLElement;
  private readonly note = h('input', { id: 'note-text', placeholder: 'Note text, then click the map', maxlength: LIMITS.text, 'aria-label': 'Note text' });
  private readonly videoUrl = h('input', { id: 'video-draft-url', placeholder: 'Clip or VOD link', maxlength: LIMITS.url, 'aria-label': 'Video link' });
  private readonly videoTitle = h('input', { id: 'video-draft-title', placeholder: 'What it shows (optional)', maxlength: LIMITS.videoTitle, 'aria-label': 'Video title' });
  private readonly video = h('div', { class: 'video-draft' }, this.videoUrl, this.videoTitle);
  private readonly hint = h('p', { class: 'hint' });

  constructor(state: EditorState) {
    super(state, h('div', { class: 'tool-section' }), ['tool', 'draft']);
    this.utils = utilityFor(state.strat.side).map(u => h('button', { 'data-util': u.id, onclick: () => state.setUtil(u.id) }, h('b', {}, u.code), u.label));
    this.palette = h('div', { class: 'util-pick', id: 'util-pick' }, this.utils);
    this.note.addEventListener('input', () => state.setNoteText(this.note.value));
    this.note.addEventListener('keydown', e => { if (e.key === 'Enter') this.note.blur(); });
    const draft = () => state.setVideoDraft(this.videoUrl.value, this.videoTitle.value);
    for (const el of [this.videoUrl, this.videoTitle]) {
      el.addEventListener('input', draft);
      el.addEventListener('keydown', e => { if (e.key === 'Enter') el.blur(); });
    }
    this.el.append(h('h2', {}, 'Tools'), h('div', { class: 'seg tools', role: 'toolbar', 'aria-label': 'Tools' }, this.buttons), this.palette, this.note, this.video, this.hint);
  }

  private pick(id: string): void {
    this.state.setTool(id);
    const tool = activeTool(this.state);
    if (tool.takesText) this.note.focus();
    if (tool.takesVideo) this.videoUrl.focus();
  }

  render(): void {
    const { state } = this, tool = activeTool(state);
    this.buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool.id)));
    this.utils.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.util === state.util)));
    this.palette.hidden = !tool.takesUtility;
    this.note.hidden = !tool.takesText;
    this.video.hidden = !tool.takesVideo;
    if (document.activeElement !== this.note) this.note.value = state.noteText;
    if (!this.video.contains(document.activeElement)) { this.videoUrl.value = state.videoDraft.url; this.videoTitle.value = state.videoDraft.title; }
    this.hint.textContent = tool.hint(state);
  }
}
