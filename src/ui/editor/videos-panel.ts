// Videos in the editor: the strat's own list (a VOD of the execute, a clip of a lineup), and the
// fields for a video pinned on the map, shown in the inspector.
import type { EditorState } from '../../editor/state';
import { LIMITS } from '../../model/limits';
import type { VideoItem } from '../../model/strat';
import { formatTime, parseTime, Video, videoTitle } from '../../model/video';
import { bindEdit, EditorPart } from '../component';
import { clear, h } from '../dom';
import { videoButtons } from '../video-player';

export class VideosPanel extends EditorPart {
  private readonly list = h('ul', { class: 'videos', id: 'videos' });
  private readonly url = h('input', { id: 'video-url', placeholder: 'Paste a YouTube, Twitch, Vimeo… link', maxlength: LIMITS.url, 'aria-label': 'Video link' });
  private readonly title = h('input', { id: 'video-title', placeholder: 'What it shows (optional)', maxlength: LIMITS.videoTitle, 'aria-label': 'Video title' });

  constructor(state: EditorState, private readonly host: string) {
    super(state, h('section', { class: 'videos-section' }), ['videos']);
    const add = () => {
      if (state.videos.add(this.url.value, this.title.value)) { this.url.value = ''; this.title.value = ''; }
    };
    for (const el of [this.url, this.title]) el.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    this.el.append(h('h2', {}, 'Videos'), this.list);
    if (!state.readonly) this.el.append(h('div', { class: 'video-add' }, this.url, this.title, h('button', { id: 'add-video', onclick: add }, 'Add video')));
  }

  render(): void {
    const { state } = this, videos = state.strat.videos;
    if (!videos.length) {
      clear(this.list, h('li', { class: 'empty' }, state.readonly ? 'No videos.' : 'Link a VOD or clip that explains the strat. To show a spot, use the Video tool on the map.'));
      return;
    }
    clear(this.list, videos.map(v => h('li', { 'data-video': v.id },
      h('div', { class: 'video-text' }, h('strong', {}, videoTitle(v)), h('span', {}, Video.read(v.url, v.start)?.describe() ?? '')),
      videoButtons(v, this.host),
      state.readonly ? null : h('button', { class: 'small danger', 'aria-label': 'Remove video', onclick: () => state.videos.remove(v.id) }, '×'))));
  }
}

/** The inspector's fields for a pinned video: its title, link and start, and Play. */
export function videoFields(state: EditorState, it: VideoItem, host: string): HTMLElement {
  const buttons = videoButtons(it, host);
  if (state.readonly) return h('div', { class: 'video-fields' }, buttons);
  const title = h('input', { id: 'item-video-title', value: it.title, maxlength: LIMITS.videoTitle, placeholder: 'What it shows', 'aria-label': 'Video title' });
  bindEdit(state, title, v => state.videos.updateItem(it.id, { title: v }));
  const url = h('input', { id: 'item-video-url', value: it.url, maxlength: LIMITS.url, 'aria-label': 'Video link' });
  url.addEventListener('change', () => { if (!state.videos.updateItem(it.id, { url: url.value })) url.value = it.url; });
  const start = h('input', { id: 'item-video-start', value: it.start ? formatTime(it.start) : '', placeholder: '0:00', 'aria-label': 'Starts at' });
  start.addEventListener('change', () => {
    const t = parseTime(start.value);
    if (t === null && start.value.trim()) { state.notice('Write the start as 1:05, 65 or 1m5s.'); return; }
    state.videos.updateItem(it.id, { start: t ?? 0 });
  });
  return h('div', { class: 'video-fields' },
    h('label', { class: 'field' }, h('span', {}, 'Title'), title),
    h('label', { class: 'field' }, h('span', {}, 'Link'), url),
    h('label', { class: 'field' }, h('span', {}, 'Starts at'), start),
    buttons);
}
