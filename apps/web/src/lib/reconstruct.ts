import {
  ASSUMED_RATE_PCT,
  emi,
  exactFeatures,
  type RawProfile,
  type ScoreResult,
  type ShadowPayload,
} from '@datashadow/core';

export interface ReconstructedFactor {
  factor: string;
  serverSaw: string;
  localContext: string;
  points: number;
}

export interface ReconstructedReport {
  applicantName: string;
  summary: string;
  estimatedEmi: number;
  idDiagnostic: string | null;
  factors: ReconstructedFactor[];
}

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

const DECISION_WORD: Record<ScoreResult['decision'], string> = {
  APPROVED: 'Eligible',
  REFER: 'Needs manual review',
  DECLINED: 'Not eligible',
};

/**
 * Reconstruct a personalized, exact-value report purely on the user's device
 * by combining the generic server (or local) band decision with the raw values
 * that never left the browser.
 */
export function reconstructResult(
  normalized: RawProfile,
  payload: ShadowPayload,
  result: ScoreResult,
  today: Date = new Date(),
): ReconstructedReport {
  const exact = exactFeatures(normalized, today);
  const estEmi = Math.round(emi(normalized.loanAmount, ASSUMED_RATE_PCT, normalized.tenureMonths));
  const totalOutflow = Math.round(normalized.monthlyObligations + estEmi);

  const localByFactor: Record<string, string> = {
    income: `Your exact income is ${inr(exact.income)}/mo`,
    foir: `${inr(normalized.monthlyObligations)} existing EMIs + ${inr(estEmi)} est. EMI (${ASSUMED_RATE_PCT}%) = ${inr(totalOutflow)}/mo (${exact.postLoanFoirPct.toFixed(1)}% of income)`,
    lti: `${inr(normalized.loanAmount)} loan / ${inr(exact.income * 12)} annual income = ${exact.ltiX.toFixed(2)}x`,
    age: `DOB ${normalized.dob} -> age ${exact.age} yrs`,
    employment: `Employment: ${normalized.employmentType.replace('_', ' ')}`,
    employed: `${normalized.yearsEmployed} years in current work`,
    purpose: `Purpose: ${normalized.loanPurpose} (${normalized.tenureMonths} months)`,
  };

  let idDiagnostic: string | null = null;
  const { aadhaarValid, panValid } = payload.features.idChecks;
  if (!aadhaarValid || !panValid) {
    const failed: string[] = [];
    if (!aadhaarValid) failed.push('Aadhaar failed the local Verhoeff checksum');
    if (!panValid) failed.push('PAN failed the local format/holder-code check');
    idDiagnostic = `${failed.join(' and ')}. The server only received boolean pass/fail flags, never your ID numbers.`;
  }

  const factors: ReconstructedFactor[] = result.contributions.map((c) => ({
    factor: c.factor,
    serverSaw: c.label,
    localContext: localByFactor[c.factor] ?? c.label,
    points: Math.round(c.points),
  }));

  const summary = `${normalized.fullName}: ${DECISION_WORD[result.decision]} (score ${result.score}/100) for a ${inr(normalized.loanAmount)} ${normalized.loanPurpose} loan over ${normalized.tenureMonths} months (est. EMI ${inr(estEmi)}/mo).`;

  return {
    applicantName: normalized.fullName,
    summary,
    estimatedEmi: estEmi,
    idDiagnostic,
    factors,
  };
}
