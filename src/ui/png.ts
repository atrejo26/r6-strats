// A phase on one floor as a PNG: the floor with its items, and the comms text beside
// it, ready to drop into Discord or a slide deck.
import { imageUrl, type Floor, type GameMap } from '../data/maps';
import { CommsWriter } from '../model/comms';
import { kindOf } from '../model/kinds';
import { sideName, type Strat } from '../model/strat';
import { SVG_NS, s } from './dom';
import { arrowDefs, color, paintItem, paintSites } from './paint';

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
    ctx.fillStyle = '#0f1012';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bg, 0, 0, floor.w, floor.h);
    ctx.drawImage(overlay, 0, 0, floor.w, floor.h);

    // the text panel
    let y = 34;
    const x = floor.w + 24, width = PANEL - 44;
    const site = map.sites.find(t => t.id === strat.site);
    ctx.fillStyle = '#e6e8eb';
    ctx.font = "700 30px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
    for (const l of wrap(ctx, strat.name, width)) { ctx.fillText(l, x, y); y += 32; }
    ctx.font = "500 17px Barlow, Arial, sans-serif";
    ctx.fillStyle = '#9aa0a8';
    const sub = `${map.name} · ${sideName(strat.side)}${site ? ` · ${site.name}` : ''}`;
    for (const l of wrap(ctx, sub, width)) { ctx.fillText(l, x, y); y += 22; }
    ctx.fillStyle = '#f7a800';
    ctx.font = "600 22px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
    y += 12;
    ctx.fillText(`${strat.phases[phase].name} · ${floor.name}`, x, y);
    y += 26;
    for (const line of new CommsWriter(strat).phaseLines(strat.phases[phase])) {
      if (y > H - 30) break;
      ctx.fillStyle = color(line.p);
      ctx.beginPath();
      ctx.arc(x + 6, y - 5, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e6e8eb';
      ctx.font = "600 19px 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
      ctx.fillText(line.who, x + 20, y);
      y += 22;
      ctx.font = "400 15px Barlow, Arial, sans-serif";
      ctx.fillStyle = '#c9cdd2';
      for (const part of line.parts) for (const l of wrap(ctx, part, width - 20)) { ctx.fillText(l, x + 20, y); y += 19; }
      y += 8;
    }
    ctx.fillStyle = '#6b7079';
    ctx.font = "400 12px Barlow, Arial, sans-serif";
    ctx.fillText("Floor art: R6Calls, on Ubisoft's maps. Made with R6 Strats.", x, H - 14);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob(b => (b ? ok(b) : fail(new Error('toBlob'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(overlayUrl);
  }
}
