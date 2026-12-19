// The app's addresses, all after the # so the site stays static:
//   #               the library
//   #edit=<id>      a strat saved in this browser
//   #s=<data>       a shared strat inside the link, read-only until saved
//   #shared         a shared strat opened from a pasted link
import { LinkCodec } from '../model/codecs';
import { isId } from '../model/parse';

export type Route =
  | { kind: 'library' }
  | { kind: 'edit'; id: string }
  | { kind: 'link'; data: string }
  | { kind: 'shared' };

export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h.startsWith(LinkCodec.PREFIX)) return { kind: 'link', data: h.slice(LinkCodec.PREFIX.length) };
  if (h.startsWith('edit=') && isId(h.slice(5))) return { kind: 'edit', id: h.slice(5) };
  if (h === 'shared') return { kind: 'shared' };
  return { kind: 'library' };
}

export function hashFor(r: Route): string {
  switch (r.kind) {
    case 'library': return '';
    case 'edit': return `edit=${r.id}`;
    case 'link': return `${LinkCodec.PREFIX}${r.data}`;
    case 'shared': return 'shared';
  }
}
