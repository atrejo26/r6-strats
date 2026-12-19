import { sanitize } from '../../src/model/validate';
import type { Strat } from '../../src/model/strat';

/** A strat as it comes back from storage: validated, with anchors. */
export function validated(s: unknown): Strat {
  const out = sanitize(JSON.parse(JSON.stringify(s)));
  if (!out) throw new Error('not a strat');
  return out;
}
