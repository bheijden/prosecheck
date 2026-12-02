#!/usr/bin/env node
// Chooses how many clusters to cut the archive into, and which cluster to
// publish, by making both selectors agree.
//
// pr-cluster.mjs fits one k and publishes the cluster with the largest share of
// signed descriptions. On 2026-09-07 that picked a front-end styling cluster --
// 39.0% signed against 34.7% for the register -- because front-end work is
// heavily agent-assisted, so its descriptions carry signatures without being a
// way of writing. The rule then failed its own example and nothing was
// published, which is the only reason it was noticed.
//
// Two things went wrong there, and this addresses both.
//
// k was fixed at 10, and 10 was the worst available. On that archive k=8 and
// k=12 both reached 22 of 24 on data/corpus, k=11 reached 21, k=9 reached 19,
// and k=10 reached 16. At 10 the register had split, leaving several
// agent-heavy subject clusters at the same signature level, so which one led
// was close to noise.
//
// And one selector chose alone. There are two, and they are independent:
//
//   signature  the cluster with the largest share of signed descriptions
//   growth     the largest of recent weeks among those that rose from under
//              2% of pull requests to over 20% -- what load-bearing does
//
// Neither is reliable by itself. Signature is fooled by work that is
// agent-assisted without being agent-written; growth is fooled by anything that
// arrived recently for other reasons, and on four earlier fits it admitted two
// candidates every time and picked wrong three times. But they fail for
// unrelated reasons, so a fit where they land on the same cluster is one where
// neither excuse applies. That is the whole of the rule here: sweep k, keep the
// fits where the two agree, and take the one whose signature share is furthest
// clear of its runner-up. Nothing is published from a fit where they disagree,
// or where they agree on a cluster that leads by less than MIN_GAP: see
// tools/pr-select.mjs for that rule and the morning that made it necessary.
//
// If no fit qualifies, nothing is written, the run exits 3, and the list
// already shipped stays. A week without a refresh costs a week of drift; publishing the wrong
// cluster costs the rule.
//
//   node tools/pr-fit.mjs                sweep, report, write nothing
//   node tools/pr-fit.mjs --write        and rebuild the rule from the winner
//   node tools/pr-fit.mjs --ks 8,10,12   a different sweep
//   node tools/pr-fit.mjs --min-gap 0.1  accept a closer lead (default in pr-select.mjs)

import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { choose, MIN_GAP as DEFAULT_GAP } from './pr-select.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const KS = String(arg('--ks', '8,9,10,11,12')).split(',').map(Number);
const WRITE = process.argv.includes('--write');
const MIN_GAP = Number(arg('--min-gap', DEFAULT_GAP));
const pct = (v) => `${(100 * v).toFixed(1)}%`;

// --keep leaves the per-k dumps for tools/selector-backtest.mjs, which is how
// the choice here gets checked against data/corpus.
const KEEP = arg('--keep', '');
const work = KEEP || mkdtempSync(join(tmpdir(), 'pr-fit-'));
const cluster = (extra, quiet = false) => execFileSync('node',
  ['--max-old-space-size=6000', join(ROOT, 'tools/pr-cluster.mjs'), ...extra],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // The iteration counter is progress, not output, and five fits of it buries
    // the sweep. A fit that fails still throws.
    stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'inherit'] });

// One fit, read back as data rather than as console output.
function fit(k) {
  const dump = join(work, `k${k}.json`);
  cluster(['--k', String(k), '--dry', '--dump', dump], true);
  return JSON.parse(readFileSync(dump, 'utf8'));
}

console.log(`sweeping k = ${KS.join(', ')} over the archive\n`);
const fits = KS.map((k) => fit(k));
const { winner, judged, agreed } = choose(fits, MIN_GAP);
for (const j of judged) {
  console.log(`  k=${String(j.k).padStart(2)}  signature -> ${pct(j.signature.stamped)} `
    + `"${j.signature.words.slice(0, 4).join(' ')}"`);
  console.log(`        growth    -> ${j.growth ? `${pct(j.growth.end)} of recent weeks, `
    + `"${j.growth.words.slice(0, 4).join(' ')}"` : 'nothing arrived'}`);
  const verdict = !j.agree ? 'disagree' : j.gap >= MIN_GAP ? 'AGREE' : 'agree, too close';
  console.log(`        ${verdict}   gap to runner-up ${pct(j.gap)}`
    + `   (${j.admitted} admitted)\n`);
}

// Exit 3 is "nothing published today", which the workflow reports as a
// warning and not a failure: the list already shipped stays.
if (!winner) {
  if (!agreed.length) {
    console.error('no k produced agreement between the two selectors; nothing written.');
  } else {
    const best = agreed.reduce((b, j) => (j.gap > b.gap ? j : b));
    console.error(`${agreed.length} of ${judged.length} fits agree, but the widest lead is `
      + `${pct(best.gap)} (k=${best.k}), under the ${pct(MIN_GAP)} needed; nothing written.`);
    console.error('a lead that close is two clusters at the same signature level, and which '
      + 'one wins changes from day to day. See tools/pr-select.mjs.');
  }
  console.error('the list already shipped stays. Look at the sweep above before forcing one.');
  if (!KEEP) rmSync(work, { recursive: true, force: true });
  process.exit(3);
}

console.log(`${agreed.length} of ${judged.length} fits agree, `
  + `${judged.filter((j) => j.agree && j.gap >= MIN_GAP).length} by ${pct(MIN_GAP)} or more. `
  + `Taking k=${winner.k}, the widest gap at ${pct(winner.gap)}.`);
console.log(`publishing "${winner.signature.words.slice(0, 8).join(' ')}"`);

if (WRITE) {
  console.log(`\nre-running k=${winner.k} to write the rule and the page data:`);
  process.stdout.write(cluster(['--k', String(winner.k), '--write']));
}
if (!KEEP) rmSync(work, { recursive: true, force: true });
