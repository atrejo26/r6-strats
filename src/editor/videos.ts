// Video links in the editor: the strat's own list (videos that explain the whole strat), and
// changes to a video pinned on the map. It changes the strat only through EditorState's change()
// and edit(), so undo, autosave and the topics work as they do for everything else.
import { LIMITS } from '../model/limits';
import { newId } from '../model/parse';
import type { VideoItem } from '../model/strat';
import { Video, type VideoLink } from '../model/video';
import type { EditorState } from './state';

export const VIDEO_HELP = 'Paste a video link first: YouTube, Twitch, Vimeo, Streamable, Google Drive or any https link.';

/** A change to a video: a new title (as it's typed), a new link, or a new start time in seconds. */
export interface VideoPatch { title?: string; url?: string; start?: number }

export class VideoEditor {
  constructor(private readonly state: EditorState) {}

  /** Adds a video to the strat's list; false (with a notice) when the link isn't one or the list is full. */
  add(text: string, title = ''): boolean {
    const { state } = this;
    if (state.strat.videos.length >= LIMITS.videos) { state.notice(`A strat lists at most ${LIMITS.videos} videos. Pin more on the map.`); return false; }
    const v = Video.read(text);
    if (!v) { state.notice(VIDEO_HELP); return false; }
    return state.change(s => {
      s.videos.push({ id: newId(), url: v.url, start: v.start, title: title.trim().slice(0, LIMITS.videoTitle) });
    }, ['videos']);
  }

  remove(id: string): void {
    if (!this.state.strat.videos.some(v => v.id === id)) return;
    this.state.change(s => { s.videos = s.videos.filter(v => v.id !== id); }, ['videos']);
  }

  /** Changes a video in the strat's list. */
  update(id: string, patch: VideoPatch): boolean {
    return this.state.strat.videos.some(v => v.id === id) && this.apply(patch, s => s.videos.find(v => v.id === id), ['videos']);
  }

  /** Changes a video pinned on the map, in the shown phase. */
  updateItem(id: string, patch: VideoPatch): boolean {
    const isVideo = (it: unknown): it is VideoItem => !!it && (it as VideoItem).k === 'video';
    return isVideo(this.state.item(id)) && this.apply(patch, () => {
      const it = this.state.item(id);
      return isVideo(it) ? it : undefined;
    }, ['items']);
  }

  /**
   * A new title is a small edit while typing (one undo step for the whole field, via bindEdit);
   * a new link or start is a change of its own. A link that isn't a video changes nothing.
   */
  private apply(patch: VideoPatch, find: (s: EditorState['strat']) => VideoLink | undefined, topics: ['videos'] | ['items']): boolean {
    const { state } = this;
    if (patch.title !== undefined) {
      const title = patch.title.trim().slice(0, LIMITS.videoTitle);
      state.edit(s => { const v = find(s); if (v) v.title = title; }, topics);
    }
    if (patch.url === undefined && patch.start === undefined) return true;
    const current = find(state.strat);
    if (!current) return false;
    const v = patch.url !== undefined ? Video.read(patch.url, patch.start) : Video.read(current.url, patch.start);
    if (!v) { state.notice(VIDEO_HELP); return false; }
    if (v.url === current.url && v.start === current.start) return true;
    return state.change(s => {
      const target = find(s);
      if (target) Object.assign(target, { url: v.url, start: v.start });
    }, topics);
  }
}
