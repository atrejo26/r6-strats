// The ways a strat leaves the editor: a share link, text for Discord, a PNG, a file. The header
// shows a button for each exporter in EXPORTERS, so a new way out is one class here.
import type { EditorState } from '../../editor/state';
import { FileCodec, LinkCodec } from '../../model/codecs';
import { copyText, download, h, slug } from '../dom';
import { showDialog } from '../dialog';
import { renderPng } from '../png';
import type { Services } from '../view';

export abstract class Exporter {
  abstract readonly id: string;
  abstract readonly label: string;
  abstract run(state: EditorState, services: Services): Promise<void>;
}

export class LinkExporter extends Exporter {
  readonly id = 'share';
  readonly label = 'Share link';
  private readonly codec = new LinkCodec();

  async run(state: EditorState, services: Services): Promise<void> {
    state.flush();
    const url = this.codec.link(state.strat, services.pageUrl());
    const copied = await copyText(url);
    const field = h('input', { value: url, readOnly: true, 'aria-label': 'Share link', onfocus: (e: Event) => (e.target as HTMLInputElement).select() });
    showDialog('share-dialog', copied ? 'Link copied' : 'Share link',
      h('p', {}, `The whole strat is inside the link (${url.length} characters). Anyone with it sees a read-only copy and can save their own. Nothing is uploaded.`),
      field);
    field.select();
  }
}

export class TextExporter extends Exporter {
  readonly id = 'copy-text';
  readonly label = 'Copy as text';

  async run(state: EditorState, services: Services): Promise<void> {
    services.notify((await copyText(state.comms().text())) ? 'Strat copied as text.' : "Couldn't copy here.");
  }
}

export class PngExporter extends Exporter {
  readonly id = 'png';
  readonly label = 'PNG';

  async run(state: EditorState, services: Services): Promise<void> {
    const { strat, map, floor, phase } = state;
    try {
      const blob = await renderPng(strat, map, floor, phase);
      download(`${slug(strat.name)}-${slug(strat.phases[phase].name)}-${floor.name.toLowerCase()}.png`, blob);
    } catch {
      services.notify("Couldn't make the picture in this browser.");
    }
  }
}

export class FileExporter extends Exporter {
  readonly id = 'json';
  readonly label = 'File';
  private readonly codec = new FileCodec();

  async run(state: EditorState): Promise<void> {
    state.flush();
    download(`${slug(state.strat.name)}.r6strat.json`, new Blob([this.codec.encode(state.strat)], { type: FileCodec.TYPE }));
  }
}

export const EXPORTERS: readonly Exporter[] = [new LinkExporter(), new TextExporter(), new PngExporter(), new FileExporter()];
