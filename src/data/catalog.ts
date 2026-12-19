// Operators, roles and utility. The operator lists are suggestions only: any name can
// be typed, so a new season's operators work before this list is updated.

export const ATTACKERS = [
  'Ace', 'Amaru', 'Ash', 'Blackbeard', 'Blitz', 'Brava', 'Buck', 'Capitão', 'Deimos', 'Dokkaebi',
  'Finka', 'Flores', 'Fuze', 'Glaz', 'Gridlock', 'Grim', 'Hibana', 'Iana', 'IQ', 'Jackal', 'Kali',
  'Lion', 'Maverick', 'Montagne', 'Nomad', 'Nøkk', 'Osa', 'Ram', 'Sens', 'Sledge', 'Striker',
  'Thatcher', 'Thermite', 'Twitch', 'Ying', 'Zero', 'Zofia',
];

export const DEFENDERS = [
  'Alibi', 'Aruni', 'Azami', 'Bandit', 'Castle', 'Caveira', 'Clash', 'Doc', 'Echo', 'Ela', 'Fenrir',
  'Frost', 'Goyo', 'Jäger', 'Kaid', 'Kapkan', 'Lesion', 'Maestro', 'Melusi', 'Mira', 'Mozzie', 'Mute',
  'Oryx', 'Pulse', 'Rauora', 'Rook', 'Sentry', 'Skopós', 'Smoke', 'Solis', 'Tachanka', 'Thorn',
  'Thunderbird', 'Tubarão', 'Valkyrie', 'Vigil', 'Wamai', 'Warden',
];

export const ROLES = {
  atk: ['Entry', 'Hard breach', 'Support', 'Flex', 'Intel', 'Anchor'],
  def: ['Anchor', 'Flex', 'Roam', 'Intel', 'Support'],
} as const;

export type Side = 'atk' | 'def';

/** One kind of marker on the board, shown as a diamond with a short code. */
export interface UtilKind {
  id: string;
  label: string;
  code: string;   // 1-2 letters drawn in the marker
  side: Side | 'any';
  wall?: true;    // sits on a wall or floor: named after the rooms either side
}

export const UTILITY: UtilKind[] = [
  { id: 'reinforce', label: 'Reinforce', code: 'R', side: 'def', wall: true },
  { id: 'rotate', label: 'Rotation hole', code: 'RH', side: 'def', wall: true },
  { id: 'shield', label: 'Shield', code: 'S', side: 'def' },
  { id: 'wire', label: 'Barbed wire', code: 'W', side: 'def' },
  { id: 'cam', label: 'Camera', code: 'C', side: 'def' },
  { id: 'gadget-def', label: 'Gadget', code: 'G', side: 'def' },
  { id: 'impact', label: 'Impact / C4', code: 'I', side: 'def' },
  { id: 'drone', label: 'Drone', code: 'D', side: 'atk' },
  { id: 'breach', label: 'Soft breach', code: 'B', side: 'atk', wall: true },
  { id: 'hard', label: 'Hard breach', code: 'H', side: 'atk', wall: true },
  { id: 'smoke', label: 'Smoke', code: 'SM', side: 'atk' },
  { id: 'flash', label: 'Flash', code: 'F', side: 'atk' },
  { id: 'frag', label: 'Frag', code: 'FR', side: 'atk' },
  { id: 'gadget-atk', label: 'Gadget', code: 'G', side: 'atk' },
  { id: 'plant', label: 'Plant', code: 'P', side: 'atk' },
  { id: 'watch', label: 'Watch angle', code: '!', side: 'any' },
  { id: 'ping', label: 'Ping', code: '•', side: 'any' },
];

export const UTIL_BY_ID = new Map(UTILITY.map(u => [u.id, u]));

export function utilityFor(side: Side): UtilKind[] {
  return UTILITY.filter(u => u.side === side || u.side === 'any');
}

/** Player colours by slot, and the colour for team-wide items. */
export const COLORS = ['#f7a800', '#4fc3f7', '#ff6f91', '#7bd88f', '#c9a2ff'];
export const TEAM_COLOR = '#d9dde2';
