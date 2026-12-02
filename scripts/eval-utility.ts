/**
 * Utility evaluation: how much decision quality is lost by scoring on the
 * shadow (bands only) instead of exact values?
 *
 * The exact-value reference model stands in for a traditional server that sees
 * raw data. We compare its decision with the shadow scorecard's decision on a
 * large synthetic population. The numbers printed here are the numbers to quote.
 *
 * Usage: npm run eval:utility [-- 20000]
 */
import {
  buildFeatures,
  exactFeatures,
  mulberry32,
  referenceScore,
  scoreFeatures,
  syntheticProfile,
  type Decision,
} from '../packages/core/src/index';

const N = Number(process.argv[2] ?? 20000);
const today = new Date(Date.UTC(2026, 11, 1));
const rng = mulberry32(42);
const labels: Decision[] = ['APPROVED', 'REFER', 'DECLINED'];

const matrix: Record<string, Record<string, number>> = {};
for (const a of labels) {
  matrix[a] = {};
  for (const b of labels) matrix[a]![b] = 0;
}

let agree = 0;
let absErr = 0;
let severe = 0; // APPROVED <-> DECLINED flips
const byRef: Record<string, number> = { APPROVED: 0, REFER: 0, DECLINED: 0 };

for (let i = 0; i < N; i++) {
  const p = syntheticProfile(rng, today);
  const ref = referenceScore(exactFeatures(p, today));
  const sh = scoreFeatures(buildFeatures(p, today));
  matrix[ref.decision]![sh.decision]!++;
  byRef[ref.decision]!++;
  if (ref.decision === sh.decision) agree++;
  if ((ref.decision === 'APPROVED' && sh.decision === 'DECLINED') || (ref.decision === 'DECLINED' && sh.decision === 'APPROVED')) severe++;
  absErr += Math.abs(ref.score - sh.score);
}

const pct = (x: number) => ((x / N) * 100).toFixed(2) + '%';
console.log('DataShadow utility evaluation');
console.log('-----------------------------');
console.log(`synthetic applicants:                    ${N}`);
console.log(`decision agreement (shadow vs exact):    ${pct(agree)}`);
console.log(`hard flips (APPROVED <-> DECLINED):      ${pct(severe)}`);
console.log(`mean absolute score difference:          ${(absErr / N).toFixed(2)} points (0-100 scale)`);
console.log('\nconfusion matrix (rows = exact-value model, cols = shadow model)');
console.log('                APPROVED     REFER   DECLINED   class recall');
let recallSum = 0;
for (const a of labels) {
  const recall = byRef[a]! > 0 ? matrix[a]![a]! / byRef[a]! : 0;
  recallSum += recall;
  console.log(
    a.padEnd(12) +
      labels.map((b) => String(matrix[a]![b]).padStart(10)).join('') +
      (recall * 100).toFixed(1).padStart(11) + '%',
  );
}
console.log(`\nclass mix (exact model): ${labels.map((l) => `${l} ${((byRef[l]! / N) * 100).toFixed(1)}%`).join(', ')}`);
console.log(`macro-averaged class recall: ${((recallSum / labels.length) * 100).toFixed(1)}%`);
console.log('\nNote: synthetic population and a rule-based reference model. This measures');
console.log('the cost of generalization, not real-world credit risk.');
