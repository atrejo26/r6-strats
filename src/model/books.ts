// Where strats are kept when a team book is joined: the team's strats in the team book, the rest
// in this browser. The editor and the app save through this one repository and never need to
// know which a strat is in.
import type { StratRepository } from './store';
import type { Strat } from './strat';
import type { TeamBook } from './team';

export class Books implements StratRepository {
  constructor(readonly local: StratRepository, readonly team: TeamBook) {}

  list(): Strat[] {
    return [...this.team.list(), ...this.local.list()].sort((a, b) => b.updated - a.updated);
  }

  get(id: string): Strat | undefined {
    return this.team.has(id) ? this.team.get(id) : this.local.get(id);
  }

  save(s: Strat): boolean {
    return this.team.has(s.id) ? this.team.save(s) : this.local.save(s);
  }

  remove(id: string): boolean {
    return this.team.has(id) ? this.team.remove(id) : this.local.remove(id);
  }
}
