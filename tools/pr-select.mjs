// The rule tools/pr-fit.mjs uses to choose a cluster from a sweep, kept apart
// so tests/selector.mjs runs this code rather than a copy of it. The copy it
// used to hold could not have caught a change to the rule it was testing.
//
// A fit counts when its two selectors land on the same cluster AND that
// cluster leads the next on signed share by at least MIN_GAP. Of the fits that
// count, the one with the widest lead is taken. See the header of pr-fit.mjs
// for why there are two selectors.

// Agreement alone stopped protecting anything on 2026-10-13. Up to that day
// every published fit led its runner-up by 19.7 to 29.6 points. After it, two
// subject clusters -- mobile UI work ("sideways fades tall scrolled") and model
// performance work ("tok/s bit-identical float64") -- reached 35 to 40% signed,
// next to the register's 41%, and both selectors picked them often enough that
// they agreed on the wrong cluster. Most leads fell under 10 points, one to
// 0.1, and the winner changed from one morning to the next. Lists published
// from those fits caught as few as 0 of the 24 machine documents in
// data/corpus.
//
// 18 points sits under every lead from the weeks that published good lists,
// and over 40 of the 48 published since. It is not enough on its own: the
// other eight cleared it and still scored badly, which is what tools/gate.mjs
// is for. This only stops the close calls, which were most of them.
export const MIN_GAP = 0.18;

// One fit: which cluster each selector picks, and how far the signature pick
// leads the cluster with the next-highest signed share.
export function judge(clusters) {
  const signature = clusters.reduce((b, x) => (x.stamped > b.stamped ? x : b));
  const runnerUp = clusters.filter((x) => x !== signature)
    .reduce((b, x) => (!b || x.stamped > b.stamped ? x : b), null);
  const grew = clusters.filter((x) => x.arrived);
  const growth = grew.length ? grew.reduce((b, x) => (x.end > b.end ? x : b)) : null;
  return {
    signature, growth, admitted: grew.length,
    gap: runnerUp ? signature.stamped - runnerUp.stamped : 1,
    agree: !!growth && growth === signature,
  };
}

// `fits` is a list of { k, clusters }. Returns the winner, or null, along with
// what was set aside, so the caller can say why nothing was published.
export function choose(fits, minGap = MIN_GAP) {
  const judged = fits.map((f) => ({ ...judge(f.clusters), k: f.k }));
  const agreed = judged.filter((j) => j.agree);
  const clear = agreed.filter((j) => j.gap >= minGap);
  const winner = clear.length ? clear.reduce((b, j) => (j.gap > b.gap ? j : b)) : null;
  return { winner, judged, agreed, clear };
}
