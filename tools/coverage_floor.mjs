// Fails when the unit tests cover too little of the DOM-free layers: under TOTAL of all their
// statements and branches, or under MODULE of any one file's lines (a new module needs tests of
// its own, not just the rest's). Run by `npm run coverage` after Vitest writes the summary.
import { readFileSync } from 'node:fs';

const TOTAL = { statements: 92, branches: 85, functions: 90, lines: 92 };
const MODULE = 80;

const summary = JSON.parse(readFileSync('coverage/coverage-summary.json', 'utf8'));
const problems = [];
for (const [key, floor] of Object.entries(TOTAL)) {
  const pct = summary.total[key].pct;
  if (pct < floor) problems.push(`${key}: ${pct}% of the app is covered, under the ${floor}% floor`);
}
for (const [file, s] of Object.entries(summary)) {
  if (file !== 'total' && s.lines.pct < MODULE) problems.push(`${file.replace(process.cwd() + '/', '')}: ${s.lines.pct}% of its lines, under ${MODULE}%. Add tests for it.`);
}
if (problems.length) {
  console.error(`Coverage floors not met:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Coverage floors met (total ${summary.total.statements.pct}% statements, ${summary.total.branches.pct}% branches).`);
