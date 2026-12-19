// Video links: every provider answers the same questions (a contract), and each reads the link
// shapes people paste. Links that could run script, or carry a password, are refused.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatTime, parseTime, readVideoLink, Video, VIDEO_PROVIDERS, videoTitle, WebLink } from '../../src/model/video';

/** For each provider: a link people paste, and what it should read as. */
const SAMPLES: Record<string, { paste: string; url: string; start: number; embed: string | null }> = {
  YouTube: {
    paste: 'https://youtu.be/dQw4w9WgXcQ?t=1m5s',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    start: 65,
    embed: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=65',
  },
  Twitch: {
    paste: 'https://www.twitch.tv/videos/2245123456?t=1h2m3s',
    url: 'https://www.twitch.tv/videos/2245123456',
    start: 3723,
    embed: 'https://player.twitch.tv/?video=v2245123456&parent=team.example&autoplay=false&time=1h2m3s',
  },
  Streamable: { paste: 'streamable.com/abc12x', url: 'https://streamable.com/abc12x', start: 0, embed: 'https://streamable.com/e/abc12x' },
  Vimeo: { paste: 'https://vimeo.com/76979871#t=30s', url: 'https://vimeo.com/76979871', start: 30, embed: 'https://player.vimeo.com/video/76979871#t=30s' },
  'Google Drive': {
    paste: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp_-/view?usp=sharing',
    url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp_-/view',
    start: 0,
    embed: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp_-/preview',
  },
  Link: { paste: 'https://medal.tv/games/r6/clips/abc', url: 'https://medal.tv/games/r6/clips/abc', start: 0, embed: null },
};

describe('video providers', () => {
  it('has a sample for every provider', () => {
    expect(VIDEO_PROVIDERS.map(p => p.name).sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  for (const p of VIDEO_PROVIDERS) {
    describe(p.name, () => {
      const sample = SAMPLES[p.name];

      it('reads a pasted link into a normalised link and a start', () => {
        const v = Video.read(sample.paste)!;
        expect(v.provider).toBe(p);
        expect(v.url).toBe(sample.url);
        expect(v.start).toBe(sample.start);
      });

      it('reads its own normalised link back the same', () => {
        const v = Video.read(sample.url, sample.start)!;
        expect(v.provider).toBe(p);
        expect(v.url).toBe(sample.url);
        expect(Video.read(v.watchUrl)!.start).toBe(sample.start);
      });

      it('embeds only from the origins it declares (the CSP frame-src)', () => {
        const v = Video.read(sample.paste)!;
        expect(v.embedUrl('team.example')).toBe(sample.embed);
        expect(v.embeddable).toBe(sample.embed !== null);
        if (sample.embed) expect(p.frameOrigins).toContain(new URL(sample.embed).origin);
        else expect(p.frameOrigins).toEqual([]);
      });
    });
  }

  it('reads the other link shapes people paste', () => {
    const yt = (s: string) => Video.read(s)?.url;
    for (const s of ['youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=x', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'http://youtube.com/embed/dQw4w9WgXcQ']) {
      expect(yt(s), s).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
    expect(Video.read('https://www.youtube.com/watch?v=short')?.provider).toBeInstanceOf(WebLink);
    expect(Video.read('https://clips.twitch.tv/FunnyClip-abc_1')?.url).toBe('https://clips.twitch.tv/FunnyClip-abc_1');
    expect(Video.read('https://www.twitch.tv/somebody/clip/FunnyClip')?.label).toBe('Twitch clip');
    expect(Video.read('https://clips.twitch.tv/embed?clip=FunnyClip')?.embedUrl('localhost')).toBe('https://clips.twitch.tv/embed?clip=FunnyClip&parent=localhost&autoplay=false');
    expect(Video.read('https://www.twitch.tv/videos/1')?.label).toBe('Twitch VOD');
    expect(Video.read('https://www.twitch.tv/videos/1')?.embedUrl('bad host')).toBeNull();
    expect(Video.read('https://www.twitch.tv/somebody')?.provider).toBeInstanceOf(WebLink);
    expect(Video.read('https://vimeo.com/123456/abcdef12')?.embedUrl('x')).toBe('https://player.vimeo.com/video/123456?h=abcdef12');
    expect(Video.read('https://player.vimeo.com/video/123456?h=abcdef12')?.url).toBe('https://vimeo.com/123456/abcdef12');
    expect(Video.read('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp')?.url).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view');
    expect(Video.read('https://streamable.com/e/abc12x')?.url).toBe('https://streamable.com/abc12x');
  });

  it('starts at a given time only where the provider can', () => {
    expect(Video.read('https://youtu.be/dQw4w9WgXcQ', 90)!.watchUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s');
    expect(Video.read('https://youtu.be/dQw4w9WgXcQ', 1e9)!.start).toBe(43_200);
    expect(Video.read('https://youtu.be/dQw4w9WgXcQ', -5)!.start).toBe(0);
    expect(Video.read('https://streamable.com/abc12x', 90)!.start).toBe(0);
    expect(Video.read('https://youtu.be/dQw4w9WgXcQ?t=65')!.describe()).toBe('YouTube from 1:05');
  });

  it('refuses links that could run script, carry a login, or are too long', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://x.example/a', 'https://user:pw@example.com/v', 'https://localhost/x', 'not a link at all', '', `https://example.com/${'a'.repeat(400)}`]) {
      expect(Video.read(bad), bad).toBeNull();
    }
  });

  it('reads stored videos from untrusted data', () => {
    expect(readVideoLink({ url: 'https://youtu.be/dQw4w9WgXcQ', start: 12, title: ` ${'x'.repeat(200)} ` })).toEqual({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 12, title: 'x'.repeat(80),
    });
    expect(readVideoLink({ url: 5 })).toBeNull();
    expect(videoTitle({ url: 'https://medal.tv/x', title: '', start: 0 })).toBe('medal.tv');
    expect(videoTitle({ url: 'nonsense', title: '', start: 0 })).toBe('Video');
  });

  it('reads and writes times', () => {
    expect(['90', '90s', '1m30s', '1:30', '0:01:30', '1m30'].map(parseTime)).toEqual([90, 90, 90, 90, 90, null]);
    expect(parseTime('2h')).toBe(7200);
    expect(parseTime('99:00:00')).toBe(43_200);
    expect(parseTime('')).toBeNull();
    expect(parseTime(null)).toBeNull();
    expect(parseTime('soon')).toBeNull();
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3723)).toBe('1:02:03');
  });

  it('lists every embedding origin in the CSP, and nothing wider', () => {
    const config = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
    expect(config).toContain('`frame-src ${FRAMES.join');
    for (const p of VIDEO_PROVIDERS) for (const o of p.frameOrigins) expect(o).toMatch(/^https:\/\/[a-z0-9.-]+$/);
  });
});
