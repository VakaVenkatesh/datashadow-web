import {
  AGE_BANDS,
  EMPLOYED_BANDS,
  INCOME_BANDS,
  LTI_BANDS,
  POST_LOAN_FOIR_BANDS,
  bandIndex,
  type AgeBand,
  type Band,
  type EmployedBand,
  type FoirBand,
  type IncomeBand,
  type LtiBand,
} from './bands';
import type { Decision, EmploymentType, LoanPurpose } from './types';

/** The derived representation that is allowed to leave the device. */
export interface ShadowFeatures {
  incomeBand: IncomeBand;
  postLoanFoirBand: FoirBand;
  ltiBand: LtiBand;
  ageBand: AgeBand;
  /** 2-digit postal circle prefix of the PIN code ("00" when unknown) */
  regionCode: string;
  employmentType: EmploymentType;
  employedBand: EmployedBand;
  loanPurpose: LoanPurpose;
  idChecks: { aadhaarValid: boolean; panValid: boolean };
}

export const SHADOW_FEATURE_KEYS = [
  'incomeBand',
  'postLoanFoirBand',
  'ltiBand',
  'ageBand',
  'regionCode',
  'employmentType',
  'employedBand',
  'loanPurpose',
  'idChecks',
] as const;

/** Points per band, aligned with the band arrays in bands.ts. */
export const POINTS = {
  income: [-10, 0, 8, 14, 18, 20],
  postLoanFoir: [20, 12, 2, -15, -30],
  lti: [10, 8, 4, -4, -15],
  age: [0, -3, 3, 6, 4, -2, -12], // index 0 is "under 18" and is handled by a hard rule
  employed: [-6, 0, 4, 6],
  employment: { salaried: 8, business: 3, self_employed: 2, other: -6 } as Record<EmploymentType, number>,
  purpose: { home: 4, vehicle: 2, education: 0, business: -2, personal: -4 } as Record<LoanPurpose, number>,
} as const;

export interface ThresholdConfig {
  approve: number;
  refer: number;
}

export const BASE_SCORE = 30;
export const THRESHOLDS: ThresholdConfig = { approve: 60, refer: 40 } as const;

export function isValidThresholds(t: ThresholdConfig): boolean {
  return (
    Number.isFinite(t.approve) &&
    Number.isFinite(t.refer) &&
    t.refer >= 0 &&
    t.approve <= 100 &&
    t.refer < t.approve
  );
}

export interface Contribution {
  factor: string;
  label: string;
  points: number;
}

export interface ScoreResult {
  score: number;
  decision: Decision;
  contributions: Contribution[];
  reasons: string[];
  flags: string[];
}

export function decide(
  contributions: Contribution[],
  flags: { minor: boolean; idFailed: boolean },
  thresholds: ThresholdConfig = THRESHOLDS,
): ScoreResult {
  const raw = BASE_SCORE + contributions.reduce((s, c) => s + c.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const reasons: string[] = [];
  const outFlags: string[] = [];
  let decision: Decision;

  if (flags.minor) {
    decision = 'DECLINED';
    outFlags.push('UNDER_18');
    reasons.push('Applicant is under 18.');
  } else if (flags.idFailed) {
    decision = 'REFER';
    outFlags.push('ID_CHECK_FAILED');
    reasons.push('Aadhaar or PAN failed local validation: routed to manual KYC.');
  } else if (score >= thresholds.approve) {
    decision = 'APPROVED';
  } else if (score >= thresholds.refer) {
    decision = 'REFER';
  } else {
    decision = 'DECLINED';
  }

  const ranked = [...contributions]
    .filter((c) => Math.round(c.points) !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    .slice(0, 4);
  for (const c of ranked) {
    const p = Math.round(c.points);
    reasons.push(`${c.label} (${p > 0 ? '+' : ''}${p})`);
  }
  return { score, decision, contributions, reasons, flags: outFlags };
}

function bandLabel(bands: readonly Band[], key: string): string {
  return bands.find((b) => b.key === key)?.label ?? key;
}

/** Evaluate the scorecard on a shadow. Identical code runs on the server and on-device. */
export function scoreFeatures(f: ShadowFeatures, thresholds: ThresholdConfig = THRESHOLDS): ScoreResult {
  const c: Contribution[] = [
    { factor: 'income', label: `Income ${bandLabel(INCOME_BANDS, f.incomeBand)}`, points: POINTS.income[bandIndex(INCOME_BANDS, f.incomeBand)] ?? 0 },
    { factor: 'foir', label: `Post-loan obligations ${bandLabel(POST_LOAN_FOIR_BANDS, f.postLoanFoirBand)} of income`, points: POINTS.postLoanFoir[bandIndex(POST_LOAN_FOIR_BANDS, f.postLoanFoirBand)] ?? 0 },
    { factor: 'lti', label: `Loan size ${bandLabel(LTI_BANDS, f.ltiBand)} annual income`, points: POINTS.lti[bandIndex(LTI_BANDS, f.ltiBand)] ?? 0 },
    { factor: 'age', label: `Age ${bandLabel(AGE_BANDS, f.ageBand)}`, points: POINTS.age[bandIndex(AGE_BANDS, f.ageBand)] ?? 0 },
    { factor: 'employment', label: `Employment: ${f.employmentType.replace('_', ' ')}`, points: POINTS.employment[f.employmentType] ?? 0 },
    { factor: 'employed', label: `Time employed ${bandLabel(EMPLOYED_BANDS, f.employedBand)}`, points: POINTS.employed[bandIndex(EMPLOYED_BANDS, f.employedBand)] ?? 0 },
    { factor: 'purpose', label: `Purpose: ${f.loanPurpose}`, points: POINTS.purpose[f.loanPurpose] ?? 0 },
  ];
  return decide(
    c,
    {
      minor: f.ageBand === 'lt18',
      idFailed: !(f.idChecks.aadhaarValid && f.idChecks.panValid),
    },
    thresholds,
  );
}
