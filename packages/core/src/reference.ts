import { AGE_BANDS, EMPLOYED_BANDS, INCOME_BANDS, LTI_BANDS, POST_LOAN_FOIR_BANDS, type Band } from './bands';
import { POINTS, decide, type Contribution, type ScoreResult } from './scorecard';
import type { ExactFeatures } from './shadow';

function interp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]!) return ys[0]!;
  const last = xs.length - 1;
  if (x >= xs[last]!) return ys[last]!;
  for (let i = 0; i < last; i++) {
    if (x <= xs[i + 1]!) {
      const t = (x - xs[i]!) / (xs[i + 1]! - xs[i]!);
      return ys[i]! + t * (ys[i + 1]! - ys[i]!);
    }
  }
  return ys[last]!;
}

const mids = (b: readonly Band[]) => b.map((x) => x.mid);

/**
 * Exact-value reference model: the same scorecard, but each factor is a
 * piecewise-linear interpolation through the band midpoints instead of a step
 * function. It stands in for "what a traditional server that sees raw values
 * would compute" and is the yardstick for measuring how much decision quality
 * is lost by only seeing bands (see scripts/eval-utility.ts).
 */
export function referenceScore(x: ExactFeatures): ScoreResult {
  const c: Contribution[] = [
    { factor: 'income', label: `Income ₹${Math.round(x.income).toLocaleString('en-IN')}`, points: interp(x.income, mids(INCOME_BANDS), [...POINTS.income]) },
    { factor: 'foir', label: `Post-loan obligations ${x.postLoanFoirPct.toFixed(0)}% of income`, points: interp(x.postLoanFoirPct, mids(POST_LOAN_FOIR_BANDS), [...POINTS.postLoanFoir]) },
    { factor: 'lti', label: `Loan size ${x.ltiX.toFixed(1)}x annual income`, points: interp(x.ltiX, mids(LTI_BANDS), [...POINTS.lti]) },
    { factor: 'age', label: `Age ${x.age}`, points: interp(x.age, mids(AGE_BANDS).slice(1), POINTS.age.slice(1)) },
    { factor: 'employment', label: `Employment: ${x.employmentType.replace('_', ' ')}`, points: POINTS.employment[x.employmentType] },
    { factor: 'employed', label: `Time employed ${x.yearsEmployed} yrs`, points: interp(x.yearsEmployed, mids(EMPLOYED_BANDS), [...POINTS.employed]) },
    { factor: 'purpose', label: `Purpose: ${x.loanPurpose}`, points: POINTS.purpose[x.loanPurpose] },
  ];
  return decide(c, { minor: x.age < 18, idFailed: !(x.aadhaarValid && x.panValid) });
}
