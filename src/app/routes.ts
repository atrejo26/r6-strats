// The app's addresses, all after the # so the site stays static:
//   #               the library
//   #edit=<id>      a strat saved in this browser
//   #s=<data>       a shared strat inside the link, read-only until saved
//   #shared         a shared strat opened from a pasted link
//   #team           the team strat book: join, create, invite
//   #join=<data>    an invite to a team book (src/model/team-client.ts)
//   #start=<data>   a server owner's link to start a team book: server, team name, access code
import { LinkCodec } from '../model/codecs';
import { isId } from '../model/parse';

export type Route =
  | { kind: 'library' }
  | { kind: 'edit'; id: string }
  | { kind: 'link'; data: string }
  | { kind: 'shared' }
  | { kind: 'team' }
  | { kind: 'join'; data: string }
  | { kind: 'start'; data: string };

export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h.startsWith(LinkCodec.PREFIX)) return { kind: 'link', data: h.slice(LinkCodec.PREFIX.length) };
  if (h.startsWith('edit=') && isId(h.slice(5))) return { kind: 'edit', id: h.slice(5) };
  if (h === 'shared') return { kind: 'shared' };
  if (h === 'team') return { kind: 'team' };
  if (h.startsWith('join=')) return { kind: 'join', data: h.slice(5) };
  if (h.startsWith('start=')) return { kind: 'start', data: h.slice(6) };
  return { kind: 'library' };
}

export function hashFor(r: Route): string {
  switch (r.kind) {
    case 'library': return '';
    case 'edit': return `edit=${r.id}`;
    case 'link': return `${LinkCodec.PREFIX}${r.data}`;
    case 'shared': return 'shared';
    case 'team': return 'team';
    case 'join': return `join=${r.data}`;
    case 'start': return `start=${r.data}`;
  }
}
