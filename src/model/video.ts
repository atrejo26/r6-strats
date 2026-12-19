// Video links: a clip or VOD that shows or explains part of a strat. A pasted link is read into a
// provider, the video's id and a start time. Providers that allow it play inside the app, in a
// sandboxed frame loaded only from the origins the CSP lists (vite.config.ts builds frame-src
// from VIDEO_PROVIDERS); any other https link opens in a new tab. A new provider is one class
// here and its entry in VIDEO_PROVIDERS (tests/unit/video.test.ts holds each to the same contract).
import { LIMITS } from './limits';

/** A video as a strat stores it: the link without its start time, the start, and a title. */
export interface VideoLink { url: string; title: string; start: number }

/** What a provider found in a link: the video's id on that provider, and where it starts. */
export interface VideoMatch { id: string; start: number }

/** The longest start time kept, in seconds (12 hours). */
export const MAX_START = 43_200;

/** Seconds from "90", "90s", "1m30s", "1h2m3s", "1:30" or "1:02:03"; null when it isn't a time. */
export function parseTime(text: string | null | undefined): number | null {
  const t = (text ?? '').trim().toLowerCase();
  if (!t) return null;
  let secs: number;
  if (/^\d{1,5}(\.\d+)?s?$/.test(t)) secs = Math.floor(parseFloat(t));
  else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(t)) secs = t.split(':').reduce((a, n) => a * 60 + Number(n), 0);
  else {
    const m = /^(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,5})s)?$/.exec(t);
    if (!m || !(m[1] || m[2] || m[3])) return null;
    secs = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  }
  return Math.min(secs, MAX_START);
}

/** "1:05", or "1:02:03" past an hour. */
export function formatTime(secs: number): string {
  const s = Math.max(0, Math.floor(secs)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** "1h2m3s", the way Twitch writes a start time. */
const hms = (secs: number): string => {
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  return `${h ? `${h}h` : ''}${h || m ? `${m}m` : ''}${s}s`;
};

const hostOf = (u: URL): string => u.hostname.toLowerCase().replace(/^(www|m)\./, '');
const startIn = (u: URL, ...keys: string[]): number => {
  for (const k of keys) {
    const v = parseTime(u.searchParams.get(k));
    if (v !== null) return v;
  }
  const hash = /^#t=(.+)$/.exec(u.hash);
  return parseTime(hash?.[1]) ?? 0;
};

export abstract class VideoProvider {
  /** What it's called: "YouTube". */
  abstract readonly name: string;
  /** The origins its player loads from. The CSP's frame-src lists exactly these. */
  abstract readonly frameOrigins: readonly string[];
  /** Whether its player can start part-way through. */
  readonly seeks: boolean = true;

  /** The video in a link on this provider, or null when the link isn't one of its videos. */
  abstract match(u: URL): VideoMatch | null;
  /** The link to open in a tab: normalised, and at `start` when the provider allows it. */
  abstract watchUrl(id: string, start: number): string;

  /** The player's address, or null when the provider only opens in a tab. `host` is the page's hostname. */
  embedUrl(_id: string, _start: number, _host: string): string | null {
    return null;
  }

  /** How the video is labelled when it has no title. */
  label(_id: string): string {
    return this.name;
  }
}

export class YouTube extends VideoProvider {
  readonly name = 'YouTube';
  readonly frameOrigins = ['https://www.youtube-nocookie.com'];
  private static readonly ID = /^[A-Za-z0-9_-]{11}$/;

  match(u: URL): VideoMatch | null {
    const host = hostOf(u);
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      id = u.pathname === '/watch' ? u.searchParams.get('v') : /^\/(?:shorts|live|embed|v)\/([^/]+)/.exec(u.pathname)?.[1] ?? null;
    }
    return id && YouTube.ID.test(id) ? { id, start: startIn(u, 't', 'start') } : null;
  }

  watchUrl(id: string, start: number): string {
    return `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`;
  }

  embedUrl(id: string, start: number): string {
    return `https://www.youtube-nocookie.com/embed/${id}?rel=0${start ? `&start=${start}` : ''}`;
  }
}

/** Twitch VODs ("v:123") and clips ("c:Slug"). Its player needs the page's hostname. */
export class Twitch extends VideoProvider {
  readonly name = 'Twitch';
  readonly frameOrigins = ['https://player.twitch.tv', 'https://clips.twitch.tv'];
  private static readonly SLUG = /^[A-Za-z0-9_-]{1,100}$/;

  match(u: URL): VideoMatch | null {
    const host = hostOf(u), parts = u.pathname.split('/').filter(Boolean);
    if (host === 'clips.twitch.tv') {
      const slug = parts[0] === 'embed' ? u.searchParams.get('clip') : parts[0];
      return slug && Twitch.SLUG.test(slug) ? { id: `c:${slug}`, start: 0 } : null;
    }
    if (host !== 'twitch.tv') return null;
    if (parts[0] === 'videos' && /^\d{1,15}$/.test(parts[1] ?? '')) return { id: `v:${parts[1]}`, start: startIn(u, 't') };
    if (parts[1] === 'clip' && Twitch.SLUG.test(parts[2] ?? '')) return { id: `c:${parts[2]}`, start: 0 };
    return null;
  }

  watchUrl(id: string, start: number): string {
    const [kind, ref] = [id.slice(0, 1), id.slice(2)];
    return kind === 'v' ? `https://www.twitch.tv/videos/${ref}${start ? `?t=${hms(start)}` : ''}` : `https://clips.twitch.tv/${ref}`;
  }

  embedUrl(id: string, start: number, host: string): string | null {
    if (!/^[a-z0-9.-]+$/i.test(host)) return null;
    const [kind, ref] = [id.slice(0, 1), id.slice(2)];
    return kind === 'v'
      ? `https://player.twitch.tv/?video=v${ref}&parent=${host}&autoplay=false${start ? `&time=${hms(start)}` : ''}`
      : `https://clips.twitch.tv/embed?clip=${ref}&parent=${host}&autoplay=false`;
  }

  label(id: string): string {
    return id.startsWith('c:') ? 'Twitch clip' : 'Twitch VOD';
  }
}

export class Streamable extends VideoProvider {
  readonly name = 'Streamable';
  readonly frameOrigins = ['https://streamable.com'];
  readonly seeks = false;

  match(u: URL): VideoMatch | null {
    if (hostOf(u) !== 'streamable.com') return null;
    const id = /^\/(?:e\/|o\/)?([A-Za-z0-9]{3,12})\/?$/.exec(u.pathname)?.[1];
    return id ? { id, start: 0 } : null;
  }

  watchUrl(id: string): string {
    return `https://streamable.com/${id}`;
  }

  embedUrl(id: string): string {
    return `https://streamable.com/e/${id}`;
  }
}

/** Vimeo videos; an unlisted one carries its hash ("123:abc"). */
export class Vimeo extends VideoProvider {
  readonly name = 'Vimeo';
  readonly frameOrigins = ['https://player.vimeo.com'];

  match(u: URL): VideoMatch | null {
    const host = hostOf(u);
    const m = host === 'vimeo.com' ? /^\/(\d{1,12})(?:\/([0-9a-f]{6,20}))?\/?$/.exec(u.pathname)
      : host === 'player.vimeo.com' ? /^\/video\/(\d{1,12})\/?$/.exec(u.pathname) : null;
    if (!m) return null;
    const hash = m[2] ?? u.searchParams.get('h');
    return { id: hash && /^[0-9a-f]{6,20}$/.test(hash) ? `${m[1]}:${hash}` : m[1], start: startIn(u) };
  }

  watchUrl(id: string, start: number): string {
    const [num, hash] = id.split(':');
    return `https://vimeo.com/${num}${hash ? `/${hash}` : ''}${start ? `#t=${start}s` : ''}`;
  }

  embedUrl(id: string, start: number): string {
    const [num, hash] = id.split(':');
    return `https://player.vimeo.com/video/${num}${hash ? `?h=${hash}` : ''}${start ? `#t=${start}s` : ''}`;
  }
}

/** A video file shared from Google Drive ("anyone with the link"). */
export class GoogleDrive extends VideoProvider {
  readonly name = 'Google Drive';
  readonly frameOrigins = ['https://drive.google.com'];
  readonly seeks = false;

  match(u: URL): VideoMatch | null {
    if (hostOf(u) !== 'drive.google.com') return null;
    const id = /^\/file\/d\/([A-Za-z0-9_-]{10,100})/.exec(u.pathname)?.[1] ?? (u.pathname === '/open' ? u.searchParams.get('id') : null);
    return id && /^[A-Za-z0-9_-]{10,100}$/.test(id) ? { id, start: 0 } : null;
  }

  watchUrl(id: string): string {
    return `https://drive.google.com/file/d/${id}/view`;
  }

  embedUrl(id: string): string {
    return `https://drive.google.com/file/d/${id}/preview`;
  }
}

/** Any other https link (Medal, Outplayed, X…): opened in a new tab, never embedded. */
export class WebLink extends VideoProvider {
  readonly name = 'Link';
  readonly frameOrigins = [];
  readonly seeks = false;

  match(u: URL): VideoMatch | null {
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? { id: u.href, start: 0 } : null;
  }

  watchUrl(id: string): string {
    return id;
  }

  label(id: string): string {
    return hostOf(new URL(id));
  }
}

/** Every provider, most specific first: the last one takes any https link. */
export const VIDEO_PROVIDERS: readonly VideoProvider[] = [new YouTube(), new Twitch(), new Streamable(), new Vimeo(), new GoogleDrive(), new WebLink()];

/** A video link read and checked: which provider, which video, and from when. */
export class Video {
  private constructor(readonly provider: VideoProvider, readonly id: string, readonly start: number) {}

  /** The video in a pasted or stored link, or null. `start` (seconds) overrides the link's own. */
  static read(text: string, start?: unknown): Video | null {
    const t = text.trim();
    if (!t || t.length > LIMITS.url) return null;
    let u: URL;
    try {
      u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.protocol === 'http:') u.protocol = 'https:';
    for (const p of VIDEO_PROVIDERS) {
      const m = p.match(u);
      if (!m) continue;
      const s = typeof start === 'number' && Number.isFinite(start) ? Math.min(Math.max(0, Math.floor(start)), MAX_START) : m.start;
      return new Video(p, m.id, p.seeks ? s : 0);
    }
    return null;
  }

  /** The link stored with the strat: normalised, without the start time. */
  get url(): string { return this.provider.watchUrl(this.id, 0); }
  /** The link to open in a tab, at the start time. */
  get watchUrl(): string { return this.provider.watchUrl(this.id, this.start); }
  get label(): string { return this.provider.label(this.id); }
  get embeddable(): boolean { return this.provider.embedUrl(this.id, 0, 'localhost') !== null; }

  embedUrl(host: string): string | null {
    return this.provider.embedUrl(this.id, this.start, host);
  }

  /** "YouTube from 1:05", for a line under the title. */
  describe(): string {
    return `${this.label}${this.start ? ` from ${formatTime(this.start)}` : ''}`;
  }
}

/** A stored video from untrusted data, or null. */
export function readVideoLink(raw: Record<string, unknown>): VideoLink | null {
  const v = typeof raw.url === 'string' ? Video.read(raw.url, raw.start) : null;
  if (!v) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, LIMITS.videoTitle) : '';
  return { url: v.url, title, start: v.start };
}

/** The title to show: its own, or the provider's label. */
export const videoTitle = (v: VideoLink): string => v.title || (Video.read(v.url)?.label ?? 'Video');
