#!/usr/bin/env node
// The cluster selector, against the cases that broke it.
//
// On 2026-09-07 the weekly fit published a front-end styling cluster: 39.0%
// signed, top words "pill inset tapping painted tall wordmark". The register
// came second at 34.7% with "pullrequest refusal ruling refused vacuous arms".
// Signature share alone picked the wrong one by 4.3 points, and the only thing
// that caught it was the rule failing its own hit example, which blocked the
// commit and turned the run red.
//
// Front-end work is heavily agent-assisted, so its descriptions carry
// signatures without being the register -- the failure recorded in
// research/load-bearing-labels.md for WebKit's build tooling at 53% signed,
// now close enough to the top to win.
//
// From 2026-10-13 the same thing happened with both selectors agreeing, so
// agreement alone stopped being enough. The second half of this file is that.
//
// This runs the selection rule tools/pr-fit.mjs imports, on those numbers.

import { judge, choose, MIN_GAP } from '../tools/pr-select.mjs';

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}   ${name}${ok || !detail ? '' : `  — ${detail}`}`);
  if (!ok) failed++;
};
const pick = (fits, gap) => choose(fits, gap).winner;

// 2026-09-07, k=10, from the run that failed. The styling cluster leads on
// signature; the register is the largest of recent weeks. `end` values are the
// share of recent weeks the run reported.
const styling = { name: 'front-end styling', stamped: 0.390, end: 0.205, arrived: true };
const register = { name: 'the register', stamped: 0.347, end: 0.423, arrived: true };
const airbyte = { name: 'airbyte', stamped: 0.114, end: 0.245, arrived: true };
const monday = { k: 10, clusters: [styling, register, airbyte] };

console.log('the fit that broke it, 2026-09-07 at k=10:');
const j = judge(monday.clusters);
check('signature alone picks the styling cluster', j.signature.name === 'front-end styling');
check('the growth test picks the register', j.growth.name === 'the register');
check('so they disagree, and that fit publishes nothing', !j.agree);

console.log('\nsweeping, with one fit that agrees:');
// k=8 on the same archive: one cluster leads on both, clear of its runner-up.
const good = { k: 8, clusters: [
  { name: 'the register', stamped: 0.364, end: 0.521, arrived: true },
  { name: 'other', stamped: 0.090, end: 0.120, arrived: false }] };
const won = pick([monday, good]);
check('the disagreeing fit is skipped and the agreeing one wins',
  won && won.k === 8 && won.signature.name === 'the register', JSON.stringify(won && won.k));

console.log('\nand when several agree, the widest gap wins:');
// Compared with no minimum lead, so this tests the ordering alone.
const narrow = { k: 9, clusters: [
  { name: 'the register', stamped: 0.40, end: 0.50, arrived: true },
  { name: 'close', stamped: 0.37, end: 0.20, arrived: false }] };
check('the fit whose lead is clearest is taken',
  pick([narrow, good], 0)?.k === 8, String(pick([narrow, good], 0)?.k));

console.log('\nand if nothing agrees:');
check('nothing is chosen, so nothing is published', pick([monday]) === null);

// 2026-12-01 at k=11, from the run that chose "sideways fades tall
// scrolled". Both selectors land on the UI cluster, and model-performance work
// sits six points behind it. The rule failed its hit example, so the commit was
// blocked; on mornings when the performance cluster won instead, the example
// happened to match and a list catching 0 of 24 machine documents shipped.
const ui = { name: 'mobile UI', stamped: 0.427, end: 0.268, arrived: true };
const perf = { name: 'model performance', stamped: 0.366, end: 0.207, arrived: true };
const infra = { name: 'pullrequest sigterm', stamped: 0.333, end: 0.251, arrived: true };
const december = { k: 11, clusters: [ui, perf, infra] };

console.log('\nthe fits that broke it again, from 2026-10-13 on:');
const d = judge(december.clusters);
check('both selectors pick the UI cluster, so they agree', d.agree && d.signature.name === 'mobile UI');
check('but its lead is under the minimum', d.gap < MIN_GAP, `${d.gap.toFixed(3)} vs ${MIN_GAP}`);
check('so that fit publishes nothing', pick([december]) === null);
check('and the reason is the lead, not disagreement',
  choose([december]).agreed.length === 1 && choose([december]).clear.length === 0);
check('a clear fit in the same sweep still wins', pick([december, good])?.k === 8);
check('every lead from the weeks that published good lists clears it (lowest was 19.7)',
  0.197 >= MIN_GAP);

console.log(failed ? `\ncluster selector: ${failed} failed` : '\ncluster selector: all hold');
process.exit(failed ? 1 : 0);
