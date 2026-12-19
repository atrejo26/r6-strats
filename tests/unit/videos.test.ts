// The editor's video links: pinning a video with the Video tool, the strat's own list, and edits
// to either, each an undo step that autosave and the topics see like any other change.
import { describe, expect, it } from 'vitest';
import { EditorState, type Topic } from '../../src/editor/state';
import { LIMITS } from '../../src/model/limits';
import type { VideoItem } from '../../src/model/strat';
import { OFFICE, sample } from './helpers';

const YT = 'https://youtu.be/dQw4w9WgXcQ?t=30';

function editor(readonly = false) {
  const st = new EditorState(sample(), { readonly });
  const seen: Topic[] = [], notices: string[] = [];
  st.events.on(['videos', 'items', 'tool'], () => seen.push('videos'));
  st.events.on('notice', m => notices.push(m!));
  return { st, seen, notices };
}

const pinned = (st: EditorState) => st.items.find((i): i is VideoItem => i.k === 'video');

describe('videos in the editor', () => {
  it('pins the pasted link where the map is clicked, then clears the boxes', () => {
    const { st, notices } = editor();
    st.setTool('video');
    expect(st.placeVideo(OFFICE)).toBe(false);
    expect(notices[0]).toMatch(/Paste a video link/);
    st.setVideoDraft(YT, ' Office smoke ');
    st.showPlayer(1);
    expect(st.placeVideo(OFFICE)).toBe(true);
    expect(pinned(st)).toMatchObject({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 30, title: 'Office smoke', p: 1 });
    expect(st.videoDraft).toEqual({ url: '', title: '' });
    expect(st.comms().text()).toContain('Office smoke (Setup, 2F Office): https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s');
    st.undo();
    expect(pinned(st)).toBeUndefined();
  });

  it('changes a pinned video: the title as typed, the link and the start as undo steps', () => {
    const { st, notices } = editor();
    st.setVideoDraft(YT, '');
    st.placeVideo(OFFICE);
    const id = pinned(st)!.id;
    st.beginEdit();
    expect(st.videos.updateItem(id, { title: 'Run out' })).toBe(true);
    st.endEdit();
    expect(pinned(st)!.title).toBe('Run out');
    expect(st.videos.updateItem(id, { start: 75 })).toBe(true);
    expect(pinned(st)!.start).toBe(75);
    expect(st.videos.updateItem(id, { start: 75 })).toBe(true);  // no change, no undo step
    expect(st.videos.updateItem(id, { url: 'https://vimeo.com/76979871' })).toBe(true);
    expect(pinned(st)).toMatchObject({ url: 'https://vimeo.com/76979871', start: 0 });
    expect(st.videos.updateItem(id, { url: 'javascript:alert(1)' })).toBe(false);
    expect(notices.at(-1)).toMatch(/Paste a video link/);
    st.undo();
    expect(pinned(st)!.start).toBe(75);
    st.undo();
    st.undo();
    expect(pinned(st)!.title).toBe('');
    // only videos can be changed this way
    expect(st.videos.updateItem(st.items[0].id, { title: 'x' })).toBe(false);
    expect(st.videos.updateItem('nope', { title: 'x' })).toBe(false);
  });

  it('keeps a list of videos for the whole strat', () => {
    const { st, seen, notices } = editor();
    expect(st.videos.add('not a link')).toBe(false);
    expect(notices).toHaveLength(1);
    expect(st.videos.add(YT, 'Full execute')).toBe(true);
    expect(seen).toContain('videos');
    const [v] = st.strat.videos;
    expect(v).toMatchObject({ title: 'Full execute', start: 30 });
    expect(st.comms().text()).toContain('Videos:\n  Full execute: https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s');
    expect(st.comms().text(0)).not.toContain('Full execute');
    expect(st.videos.update(v.id, { title: 'Execute', start: 5 })).toBe(true);
    expect(st.strat.videos[0]).toMatchObject({ title: 'Execute', start: 5 });
    expect(st.videos.update('nope', { title: 'x' })).toBe(false);
    st.videos.remove('nope');
    st.videos.remove(v.id);
    expect(st.strat.videos).toEqual([]);
    st.undo();
    expect(st.strat.videos).toHaveLength(1);
    for (let i = 1; i < LIMITS.videos; i++) st.videos.add(YT);
    expect(st.videos.add(YT)).toBe(false);
    expect(notices.at(-1)).toMatch(/at most 12 videos/);
  });

  it('changes nothing when read-only', () => {
    const { st } = editor(true);
    st.setVideoDraft(YT, '');
    expect(st.placeVideo(OFFICE)).toBe(false);
    expect(st.videos.add(YT)).toBe(false);
    expect(st.strat.videos).toEqual([]);
  });
});
