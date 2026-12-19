import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { VIDEO_PROVIDERS } from './src/model/video';

// The built page runs only its own script and style, and loads images and fonts only
// from its own site (plus data: and blob: for PNG export and pictures). Frames load only
// the video players in VIDEO_PROVIDERS (src/model/video.ts). The only other connections are
// to a team strat book a team deploys on workers.dev (team-server/, src/app/http.ts). The dev server injects styles inline,
// so the policy is added to the built page only.
const FRAMES = [...new Set(VIDEO_PROVIDERS.flatMap(p => p.frameOrigins))];
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://*.workers.dev",
  `frame-src ${FRAMES.join(' ')}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: html => html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`),
  };
}

export default defineConfig({
  base: './',
  plugins: [csp()],
  build: { assetsInlineLimit: 0, target: 'es2022' },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    benchmark: { include: ['tests/bench/**/*.bench.ts'] },
    environment: 'node',
    // The layers that run without a browser are held to coverage floors by unit tests
    // (tools/coverage_floor.mjs); the DOM layers (src/ui, src/app) are covered by tests/e2e.
    coverage: {
      provider: 'v8',
      include: ['src/data/**', 'src/model/**', 'src/editor/**', 'src/app/routes.ts'],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
