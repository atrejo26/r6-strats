// The rules that keep the app one program as it grows. Each test reads the source with the
// TypeScript compiler and fails with what to change. CLAUDE.md lists the same rules in words.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(ROOT, 'src');

interface File { path: string; text: string; tree: ts.SourceFile }

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.ts$/.test(e.name) && !e.name.endsWith('.d.ts') ? [p] : [];
  });
}

const FILES: File[] = walk(SRC).map(p => {
  const text = readFileSync(p, 'utf8');
  return { path: relative(ROOT, p).replace(/\\/g, '/'), text, tree: ts.createSourceFile(p, text, ts.ScriptTarget.ES2022, true) };
});

function nodes(f: File): ts.Node[] {
  const out: ts.Node[] = [];
  const visit = (n: ts.Node) => { out.push(n); ts.forEachChild(n, visit); };
  visit(f.tree);
  return out;
}

const line = (f: File, n: ts.Node) => `${f.path}:${f.tree.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;

/** The layer a file is in: its folder under src (src/ui/editor and src/ui/library are ui). */
const layer = (path: string) => path.split('/')[1].replace(/\.ts$/, '');

/** Internal modules a file imports, as paths under src. */
function imports(f: File): { to: string; node: ts.Node }[] {
  return nodes(f).filter(ts.isImportDeclaration).flatMap(d => {
    const spec = (d.moduleSpecifier as ts.StringLiteral).text;
    if (!spec.startsWith('.')) return [];
    const to = join(f.path, '..', spec).replace(/\\/g, '/');
    return [{ to: to.endsWith('.css') || to.endsWith('.json') ? to : `${to}.ts`, node: d }];
  });
}

/** Uses of a global name: identifiers that aren't a property name, a declaration or a type member. */
function globalUses(f: File, names: Set<string>): ts.Node[] {
  return nodes(f).filter(n => {
    if (!ts.isIdentifier(n) || !names.has(n.text)) return false;
    const p = n.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === n) return false;
    if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isPropertySignature(p)) && p.name === n) return false;
    if (ts.isParameter(p) || ts.isVariableDeclaration(p) || ts.isBindingElement(p)) return false;
    return true;
  });
}

describe('the structure holds', () => {
  it('finds the source', () => {
    expect(FILES.length).toBeGreaterThan(20);
  });

  it('imports only downward: data ← model ← editor ← ui ← app', () => {
    // a layer may import itself and the layers to its left, never one to its right
    const ORDER = ['data', 'model', 'editor', 'ui', 'app'];
    for (const f of FILES) {
      const from = ORDER.indexOf(layer(f.path));
      expect(from, `${f.path} is outside the layers ${ORDER.join(', ')}`).toBeGreaterThanOrEqual(0);
      for (const { to, node } of imports(f)) {
        if (!to.startsWith('src/') || to.endsWith('.css')) continue;
        const target = ORDER.indexOf(layer(to));
        expect(target, `${line(f, node)} imports ${to}, from the ${ORDER[target]} layer above ${ORDER[from]}: move the shared part down`).toBeLessThanOrEqual(from);
      }
    }
  });

  it('keeps screens apart: the library, editor and team screens never import each other', () => {
    for (const f of FILES) {
      const SCREENS = ['src/ui/editor/', 'src/ui/library/', 'src/ui/team/'];
      const own = SCREENS.find(s => f.path.startsWith(s));
      if (!own) continue;
      for (const { to, node } of imports(f)) {
        const other = SCREENS.find(s => s !== own && to.startsWith(s));
        expect(other, `${line(f, node)} imports ${to}: move between screens through services.nav`).toBeUndefined();
      }
    }
  });

  it('keeps the browser out of data, model, editor and routes, so they run and test in Node', () => {
    const BROWSER = new Set(['document', 'window', 'localStorage', 'sessionStorage', 'location', 'navigator', 'HTMLElement',
      'Element', 'Node', 'requestAnimationFrame', 'alert', 'fetch', 'DOMPoint', 'CSS']);
    for (const f of FILES) {
      if (!['data', 'model', 'editor'].includes(layer(f.path)) && f.path !== 'src/app/routes.ts') continue;
      for (const n of globalUses(f, BROWSER)) {
        expect.fail(`${line(f, n)} uses ${(n as ts.Identifier).text}: the ${layer(f.path)} layer is DOM-free; do it in src/ui and pass the result in`);
      }
    }
  });

  it('never turns text into markup or code', () => {
    const SINKS = new Set(['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'srcdoc', 'createContextualFragment', 'write', 'writeln']);
    for (const f of FILES) {
      for (const n of nodes(f)) {
        if (ts.isPropertyAccessExpression(n) && SINKS.has(n.name.text) && (n.name.text !== 'write' && n.name.text !== 'writeln' || /document/.test(n.expression.getText()))) {
          expect.fail(`${line(f, n)} uses ${n.name.text}: build elements with h() and s() from src/ui/dom.ts; text is always text`);
        }
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'eval') expect.fail(`${line(f, n)} calls eval`);
        if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && ['Function', 'DOMParser'].includes(n.expression.text)) expect.fail(`${line(f, n)} makes a ${n.expression.text}`);
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['setTimeout', 'setInterval'].includes(n.expression.text) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
          expect.fail(`${line(f, n)} passes a string to ${n.expression.text}: pass a function`);
        }
      }
    }
  });

  it('creates elements only through src/ui/dom.ts', () => {
    for (const f of FILES) {
      if (f.path === 'src/ui/dom.ts') continue;
      for (const n of nodes(f)) {
        if (ts.isPropertyAccessExpression(n) && /^createElement(NS)?$/.test(n.name.text) && n.parent && ts.isCallExpression(n.parent)) {
          const allowed = f.path === 'src/ui/png.ts' && n.parent.arguments[0]?.getText() === "'canvas'";
          expect(allowed, `${line(f, n)} creates an element: use h() or s() from src/ui/dom.ts`).toBe(true);
        }
      }
    }
  });

  it('touches browser storage only in src/app/main.ts, and the address only in src/app/app.ts', () => {
    const owners: [Set<string>, string, string][] = [
      [new Set(['localStorage', 'sessionStorage', 'indexedDB']), 'src/app/main.ts', 'take a KeyValueStorage or StratRepository instead'],
      [new Set(['location', 'history']), 'src/app/app.ts', 'use services.nav to move and services.pageUrl() for links'],
    ];
    for (const [names, owner, fix] of owners) {
      for (const f of FILES) {
        if (f.path === owner) continue;
        for (const n of globalUses(f, names)) expect.fail(`${line(f, n)} uses ${(n as ts.Identifier).text}: ${fix}`);
      }
    }
  });

  it('makes network requests only in src/app/http.ts, to a team strat book', () => {
    // the rest of the app takes an Http function (src/model/team-client.ts), so it's tested without a network
    const NET = new Set(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon']);
    for (const f of FILES) {
      if (f.path === 'src/app/http.ts') continue;
      for (const n of nodes(f)) {
        const name = ts.isIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) ? n.name.text : '';
        if (NET.has(name) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
          expect.fail(`${line(f, n)} uses ${name}: only src/app/http.ts makes requests; take an Http function instead`);
        }
      }
    }
  });

  it('has no any, no ts-ignore and no console output', () => {
    for (const f of FILES) {
      for (const n of nodes(f)) {
        if (n.kind === ts.SyntaxKind.AnyKeyword) expect.fail(`${line(f, n)} uses any: name the type, or unknown and check it`);
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'console') expect.fail(`${line(f, n)} writes to the console`);
      }
      expect(/@ts-(ignore|nocheck|expect-error)/.test(f.text), `${f.path} silences the type checker`).toBe(false);
    }
  });

  it('opens every module with a comment saying what it is for, and keeps modules small', () => {
    for (const f of FILES) {
      expect(f.text.startsWith('//') || f.text.startsWith('/*'), `${f.path} needs a comment at the top: what this module is for`).toBe(true);
      const lines = f.text.split('\n').length;
      expect(lines, `${f.path} is ${lines} lines: split it by responsibility`).toBeLessThanOrEqual(400);
    }
  });

  it('registers every kind of item, tool, exporter, painter, screen and video provider', () => {
    // every concrete subclass of a base, at any depth, is made in its registry
    const classes = FILES.flatMap(f => nodes(f).filter(ts.isClassDeclaration).map(c => ({
      f, name: c.name?.text ?? '',
      base: c.heritageClauses?.find(h => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText().replace(/<.*/, '') ?? '',
      abstract: !!c.modifiers?.some(m => m.kind === ts.SyntaxKind.AbstractKeyword),
    })));
    const REGISTRIES: [string, string][] = [
      ['ItemKind', 'src/model/kinds.ts'],
      ['Tool', 'src/editor/tools.ts'],
      ['Exporter', 'src/ui/editor/exporters.ts'],
      ['Painter', 'src/ui/paint.ts'],
      ['View', 'src/app/app.ts'],
      ['VideoProvider', 'src/model/video.ts'],
    ];
    for (const [base, registry] of REGISTRIES) {
      const family = new Set([base]);
      for (let grew = true; grew;) {
        grew = false;
        for (const c of classes) if (family.has(c.base) && !family.has(c.name)) { family.add(c.name); grew = true; }
      }
      const concrete = classes.filter(c => family.has(c.base) && !c.abstract);
      expect(concrete.length, `no ${base} classes found`).toBeGreaterThan(0);
      const text = FILES.find(f => f.path === registry)!.text;
      for (const c of concrete) expect(text.includes(`new ${c.name}(`), `${c.f.path}: add new ${c.name}() to ${registry}`).toBe(true);
    }
  });

  it('gives every kind of item a painter, and a sample in its contract test', async () => {
    const { KINDS } = await import('../../src/model/kinds');
    const paint = FILES.find(f => f.path === 'src/ui/paint.ts')!.text;
    const contract = readFileSync(join(ROOT, 'tests/unit/kinds.test.ts'), 'utf8');
    for (const k of Object.keys(KINDS)) {
      expect(new RegExp(`\\n\\s+${k}: new \\w+Painter\\(\\)`).test(paint), `add a painter for ${k} to PAINTERS in src/ui/paint.ts`).toBe(true);
      expect(new RegExp(`\\n\\s+${k}: `).test(contract), `add a ${k} sample to SAMPLES in tests/unit/kinds.test.ts`).toBe(true);
    }
  });

  it('holds the team server to the same rules, and has it keep no logs', () => {
    for (const p of walk(join(ROOT, 'team-server/src'))) {
      const text = readFileSync(p, 'utf8'), path = relative(ROOT, p);
      const f: File = { path, text, tree: ts.createSourceFile(p, text, ts.ScriptTarget.ES2022, true) };
      expect(text.startsWith('//'), `${path} needs a comment at the top`).toBe(true);
      expect(text.split('\n').length, `${path} is too long: split it`).toBeLessThanOrEqual(400);
      expect(/@ts-(ignore|nocheck|expect-error)/.test(text), `${path} silences the type checker`).toBe(false);
      for (const n of nodes(f)) {
        if (n.kind === ts.SyntaxKind.AnyKeyword) expect.fail(`${line(f, n)} uses any`);
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'console') expect.fail(`${line(f, n)} logs: the team server keeps no record of requests`);
      }
    }
    // the owner's tool runs on the owner's computer: same rules, and it may print to its terminal
    for (const p of walk(join(ROOT, 'team-server/tools'))) {
      const text = readFileSync(p, 'utf8'), path = relative(ROOT, p);
      const f: File = { path, text, tree: ts.createSourceFile(p, text, ts.ScriptTarget.ES2022, true) };
      expect(text.startsWith('//'), `${path} needs a comment at the top`).toBe(true);
      expect(text.split('\n').length, `${path} is too long: split it`).toBeLessThanOrEqual(400);
      expect(/@ts-(ignore|nocheck|expect-error)/.test(text), `${path} silences the type checker`).toBe(false);
      for (const n of nodes(f)) {
        if (n.kind === ts.SyntaxKind.AnyKeyword) expect.fail(`${line(f, n)} uses any`);
        // Node runs it by stripping types, which can't handle these
        if (ts.isEnumDeclaration(n) || ts.isParameterPropertyDeclaration(n, n.parent)) expect.fail(`${line(f, n)} needs code Node can run without compiling`);
        if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && !n.moduleSpecifier.text.startsWith('node:')) expect.fail(`${line(f, n)} imports ${n.moduleSpecifier.text}: the owner tool uses only node: modules`);
      }
    }
    const wrangler = readFileSync(join(ROOT, 'team-server/wrangler.jsonc'), 'utf8');
    expect(wrangler.replace(/\s+/g, ' '), 'the team server must keep no logs or traces').toContain('"observability": { "enabled": false');
  });

  it('keeps a look of its own, apart from the other R6 tools', () => {
    // R6 Callout Drill, the stats apps and the dissect report are dark, in Barlow or IBM Plex, with
    // amber, copper or cyan. This app is a paper playbook (src/ui/theme.ts); don't borrow theirs.
    const LOOK = ['src/styles.css', 'src/fonts.css', 'index.html', 'src/ui/theme.ts', 'src/ui/paint.ts', 'src/ui/png.ts'];
    const THEIRS = ['Barlow', 'IBM Plex', '#0f1012', '#f7a800', '#111718', '#d49353', '#72bcb2', '#080e19', '#52d5f2', '#0d1117', '#54d6e8'];
    for (const path of LOOK) {
      const text = readFileSync(join(ROOT, path), 'utf8').replace(/^\/\*[\s\S]*?\*\/|^\/\/.*$/gm, '');
      for (const mark of THEIRS) expect(text.toLowerCase().includes(mark.toLowerCase()), `${path} uses ${mark}, part of another R6 tool's look`).toBe(false);
    }
    // the colours drawn in SVG and the PNG are the page's own
    const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8').toLowerCase();
    const theme = readFileSync(join(ROOT, 'src/ui/theme.ts'), 'utf8');
    for (const name of ['INK', 'HIGHLIGHT']) {
      const value = new RegExp(`export const ${name} = '(#[0-9a-f]{6})'`).exec(theme)?.[1];
      expect(value && css.includes(value), `${name} in src/ui/theme.ts must match a colour in src/styles.css`).toBeTruthy();
    }
  });

  it('ships the page with a strict Content Security Policy', () => {
    const config = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    for (const rule of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
      expect(config.includes(rule), `the CSP in vite.config.ts needs ${rule}`).toBe(true);
    }
    expect(/unsafe-(inline|eval)/.test(config), 'the CSP must not allow inline or eval').toBe(false);
    // frames come only from the video players each provider declares, never a wildcard
    expect(config, 'the CSP needs frame-src built from VIDEO_PROVIDERS').toContain('`frame-src ${FRAMES.join');
    expect(/frame-src[^`'"]*(\*|https:\s|'self')/.test(config), 'frame-src must list exact origins').toBe(false);
    // connections: the page's own site, and team books on workers.dev; nothing wider
    expect(config, 'connect-src must be exactly the site and *.workers.dev').toContain(`"connect-src 'self' https://*.workers.dev"`);
    expect(readFileSync(join(ROOT, 'index.html'), 'utf8')).toContain('name="referrer" content="no-referrer"');
  });
});
