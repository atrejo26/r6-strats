// How big a strat may get. Every way in (storage, links, files, the editor) holds to these,
// so a hostile link can't make the page do unbounded work.
export const LIMITS = {
  name: 80,
  player: 40,
  text: 280,
  notes: 4000,
  phases: 8,
  phaseName: 40,
  items: 400,
  routePts: 64,
  /** Video links: a link's length, a title, and how many the strat's own list holds. */
  url: 400,
  videoTitle: 80,
  videos: 12,
} as const;

/** Players on a team; their slots are 0 to PLAYERS - 1. */
export const PLAYERS = 5;
