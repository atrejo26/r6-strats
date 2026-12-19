// Watching a video link: in a dialog, inside a sandboxed frame from the provider's own player
// (the CSP's frame-src allows only those players), or through a link that opens a new tab.
import { Video, videoTitle, type VideoLink } from '../model/video';
import { showDialog } from './dialog';
import { h } from './dom';

/** What the provider's frame may do: run its player, go full screen, open its own site in a tab. */
const SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox';

/** A link that opens the video on its own site, in a new tab that can't reach back to this page. */
export function videoLink(v: Video, text = `Open on ${v.label} ↗`): HTMLAnchorElement {
  return h('a', { class: 'ext', href: v.watchUrl, target: '_blank', rel: 'noopener noreferrer' }, text);
}

/** Play (in the app) when the provider allows it, and always a link to open it on its site. */
export function videoButtons(link: VideoLink, host: string): HTMLElement {
  const v = Video.read(link.url, link.start);
  if (!v) return h('span', {});
  return h('span', { class: 'video-actions' },
    v.embeddable ? h('button', { class: 'small primary', 'data-play': '', onclick: () => playVideo(link, host) }, '▶ Play') : null,
    videoLink(v, v.embeddable ? '↗' : `Open on ${v.label} ↗`));
}

/** Shows a video in a dialog. `host` is the page's hostname, which Twitch's player asks for. */
export function playVideo(link: VideoLink, host: string): void {
  const v = Video.read(link.url, link.start);
  const src = v?.embedUrl(host);
  if (!v || !src) return;
  const frame = h('iframe', {
    src, title: videoTitle(link), sandbox: SANDBOX, allowfullscreen: true,
    allow: 'fullscreen; picture-in-picture; encrypted-media',
    // the page sends no referrer, but YouTube's player refuses to start without the site's origin
    referrerpolicy: 'strict-origin-when-cross-origin',
  });
  showDialog('video-dialog', videoTitle(link), h('div', { class: 'video-frame' }, frame), h('p', { class: 'video-meta' }, v.describe(), ' · ', videoLink(v)));
}
