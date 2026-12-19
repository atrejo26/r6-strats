// A phase on one floor as a PNG: the floor with its items, and the comms text beside
// it, ready to drop into Discord or a slide deck.
import { imageUrl, type Floor, type GameMap } from '../data/maps';
import { CommsWriter } from '../model/comms';
import { kindOf } from '../model/kinds';
import { sideName, type Strat } from '../model/strat';
import { SVG_NS, s } from './dom';
import { arrowDefs, color, paintItem, paintSites } from './paint';
import { FONTS, HIGHLIGHT, INK, PAPER } from './theme';

const SCALE = 2;
const PANEL = 420;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = fail;
    im.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The PNG for one phase on one floor. */
export async function renderPng(strat: Strat, map: GameMap, floor: Floor, phase: number): Promise<Blob> {
  const r = Math.max(floor.w, floor.h) / 70;
  const svg = s('svg', { xmlns: SVG_NS, width: floor.w, height: floor.h, viewBox: `0 0 ${floor.w} ${floor.h}` },
    arrowDefs(), paintSites(map, floor, strat.site, r * 0.8),
    strat.phases[phase].items.filter(i => i.floor === floor.name)
      .sort((a, b) => kindOf(a).drawOrder - kindOf(b).drawOrder)
      .map(it => paintItem(it, floor, { r, players: strat.players })));
  const overlayUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const [bg, overlay] = await Promise.all([loadImage(imageUrl(floor)), loadImage(overlayUrl)]);
    await document.fonts?.ready;
    const W = floor.w + PANEL, H = Math.max(floor.h, 560);
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, floor.w, H);
    ctx.drawImage(bg, 0, 0, floor.w, floor.h);
    ctx.drawImage(overlay, 0, 0, floor.w, floor.h);

    // the text panel: a page of the playbook
    ctx.fillStyle = PAPER.bg;
    ctx.fillRect(floor.w, 0, PANEL, H);
    let y = 40;
    const x = floor.w + 24, width = PANEL - 44;
    const site = map.sites.find(t => t.id === strat.site);
    ctx.fillStyle = PAPER.text;
    ctx.font = `800 30px ${FONTS.display}`;
    for (const l of wrap(ctx, strat.name, width)) { ctx.fillText(l, x, y); y += 33; }
    ctx.font = `500 17px ${FONTS.body}`;
    ctx.fillStyle = PAPER.muted;
    const sub = `${map.name} · ${sideName(strat.side)}${site ? ` · ${site.name}` : ''}`;
    for (const l of wrap(ctx, sub, width)) { ctx.fillText(l, x, y); y += 22; }
    y += 16;
    ctx.font = `700 20px ${FONTS.display}`;
    const heading = `${strat.phases[phase].name} · ${floor.name}`;
    ctx.fillStyle = HIGHLIGHT;
    ctx.fillRect(x - 4, y - 15, Math.min(width, ctx.measureText(heading).width) + 8, 21);
    ctx.fillStyle = PAPER.text;
    ctx.fillText(heading, x, y);
    y += 30;
    for (const line of new CommsWriter(strat).phaseLines(strat.phases[phase])) {
      if (y > H - 30) break;
      ctx.fillStyle = color(line.p);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x + 6, y - 6, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PAPER.text;
      ctx.font = `700 19px ${FONTS.display}`;
      ctx.fillText(line.who, x + 20, y);
      y += 22;
      ctx.font = `400 15px ${FONTS.body}`;
      ctx.fillStyle = PAPER.soft;
      for (const part of line.parts) for (const l of wrap(ctx, part, width - 20)) { ctx.fillText(l, x + 20, y); y += 19; }
      y += 8;
    }
    ctx.fillStyle = PAPER.muted;
    ctx.font = `400 12px ${FONTS.body}`;
    ctx.fillText("Floor art: R6Calls, on Ubisoft's maps. Made with R6 Strats.", x, H - 14);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob(b => (b ? ok(b) : fail(new Error('toBlob'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(overlayUrl);
  }
}
