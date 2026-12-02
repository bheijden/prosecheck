#!/usr/bin/env node
// Scores a rebuilt rule set on data/corpus as it ships -- its own words, its
// own threshold -- and refuses it if it falls under the floor for that set.
//
// Both scheduled rebuilds used to check a rule only against its own hit and
// miss examples before committing it to main. That is one sentence each, and a
// word list can match one sentence by luck. Between 2026-10-13 and 2026-11-23
// pr-vocabulary published lists that caught 0 to 17 of the 24 machine
// documents, where the lists before had caught 18 to 22, and over the same
// weeks each load-bearing refresh flagged more human documents: 3, then 6, then
// 10 of 24, where it had flagged none. Every one of them passed its examples.
// tests/claims.mjs would have caught both, but only runs when a person pushes,
// and nobody pushed.
//
//   node tools/gate.mjs rules/pr-vocabulary.json     exit 1 under the floor
//   node tools/gate.mjs rules/*.json                 sets with no floor are skipped

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadCorpus } from '../js/corpus.mjs';
import { compileRule } from '../js/engine.mjs';

// Per set: the most human documents a rule may flag, and the fewest machine
// documents it must. tests/claims.mjs reads these, so the shipped rules and a
// rebuild are held to one set of numbers. (It also checks the exact counts
// docs/vocabulary.md quotes, which a rebuild can move and this does not.)
//
// pr-vocabulary: one false alarm is the budget tests/claims.mjs has always
// held it to. 18 is the lowest any list published before 2026-10-13 reached
// within that budget; lists from those weeks scored 18 to 22.
// load-bearing: no false alarms and 22 caught is what research/length.md
// measured when it set the 0.31 threshold, and the threshold is only right
// while that holds.
export const FLOORS = {
  'pr-vocabulary': { human: 1, machine: 18 },
  'load-bearing': { human: 0, machine: 22 },
};

// How many of each half of the corpus the set's measured rule flags.
export function score(set, corpus = loadCorpus()) {
  const measured = (set.rules || []).filter((r) => r.notable);
  if (measured.length !== 1) throw new Error(`${set.name}: expected one measured rule, found ${measured.length}`);
  const rule = compileRule(measured[0], set.name);
  return {
    human: corpus.human.filter((d) => rule.fires(d.text)).length,
    machine: corpus.ai.filter((d) => rule.fires(d.text)).length,
    of: { human: corpus.human.length, machine: corpus.ai.length },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const corpus = loadCorpus();
  let failed = 0;
  for (const path of process.argv.slice(2)) {
    const set = JSON.parse(readFileSync(path, 'utf8'));
    const floor = FLOORS[set.name];
    if (!floor) continue;
    const s = score(set, corpus);
    const ok = s.human <= floor.human && s.machine >= floor.machine;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${set.name} v${set.version}: `
      + `flags ${s.human}/${s.of.human} human (at most ${floor.human}), `
      + `${s.machine}/${s.of.machine} machine (at least ${floor.machine})`);
  }
  if (failed) {
    console.log('\nA list under its floor is not committed; the one on main stays.');
    console.log('If this keeps happening the source has moved, not the day: read the');
    console.log('rebuild\'s own output for what it picked before changing a floor.');
  }
  process.exit(failed ? 1 : 0);
}
