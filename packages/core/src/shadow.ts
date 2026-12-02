import { assessAnonymity, coarsenFeatures, DEFAULT_K_MIN, type AnonymityReport } from './anonymity';
import {
  AGE_BANDS,
  EMPLOYED_BANDS,
  INCOME_BANDS,
  LTI_BANDS,
  POST_LOAN_FOIR_BANDS,
  pickBand,
} from './bands';
import { canonicalize, randomHex, sha256Hex } from './hash';
import { ProfileError, normalizeProfile, validateProfile } from './profile';
import type { ShadowFeatures } from './scorecard';
import type { RawProfile } from './types';
import { aadhaarValid, ageOn, panValid, pincodeValid } from './validators';

export interface ShadowPayload {
  v: 1;
  /** random per-session id, unrelated to the user */
  sessionId: string;
  /** SHA-256(salt | canonical raw profile). Salt never leaves the device. */
  commitment: string;
  features: ShadowFeatures;
}

/** Assumed flat interest rate used for the local EMI estimate. */
export const ASSUMED_RATE_PCT = 11;

export function emi(principal: number, annualRatePct: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return principal / months;
  const f = Math.pow(1 + r, months);
  return (principal * r * f) / (f - 1);
}

export interface ExactFeatures {
  income: number;
  postLoanFoirPct: number;
  ltiX: number;
  age: number;
  yearsEmployed: number;
  employmentType: RawProfile['employmentType'];
  loanPurpose: RawProfile['loanPurpose'];
  aadhaarValid: boolean;
  panValid: boolean;
}

/** Exact (un-banded) quantities. Used locally and by the exact-value reference model only. */
export function exactFeatures(input: RawProfile, today: Date = new Date()): ExactFeatures {
  const raw = normalizeProfile(input);
  const income = raw.monthlyIncome;
  const monthlyEmi = emi(raw.loanAmount, ASSUMED_RATE_PCT, raw.tenureMonths);
  return {
    income,
    postLoanFoirPct: income > 0 ? ((raw.monthlyObligations + monthlyEmi) / income) * 100 : 999,
    ltiX: income > 0 ? raw.loanAmount / (income * 12) : 99,
    age: ageOn(raw.dob, today),
    yearsEmployed: raw.yearsEmployed,
    employmentType: raw.employmentType,
    loanPurpose: raw.loanPurpose,
    aadhaarValid: aadhaarValid(raw.aadhaar),
    panValid: panValid(raw.pan),
  };
}

/** Generalize exact quantities into the only granularity allowed to leave the device. */
export function toFeatures(raw: RawProfile, x: ExactFeatures): ShadowFeatures {
  return {
    incomeBand: pickBand(INCOME_BANDS, x.income).key,
    postLoanFoirBand: pickBand(POST_LOAN_FOIR_BANDS, x.postLoanFoirPct).key,
    ltiBand: pickBand(LTI_BANDS, x.ltiX).key,
    ageBand: pickBand(AGE_BANDS, x.age).key,
    regionCode: pincodeValid(raw.pincode) ? raw.pincode.trim().slice(0, 2) : '00',
    employmentType: x.employmentType,
    employedBand: pickBand(EMPLOYED_BANDS, x.yearsEmployed).key,
    loanPurpose: x.loanPurpose,
    idChecks: { aadhaarValid: x.aadhaarValid, panValid: x.panValid },
  };
}

export function buildFeatures(raw: RawProfile, today: Date = new Date()): ShadowFeatures {
  const n = normalizeProfile(raw);
  return toFeatures(n, exactFeatures(n, today));
}

export interface ShadowBuild {
  payload: ShadowPayload;
  /** stays on the device */
  salt: string;
  normalized: RawProfile;
  anonymity: AnonymityReport;
  coarsened: boolean;
}

export interface BuildShadowOptions {
  /** When true, suppress regionCode to '00' if synthetic anonymity set is below kMin. */
  autoCoarsen?: boolean;
  kMin?: number;
}

export async function buildShadow(
  raw: RawProfile,
  today: Date = new Date(),
  opts: BuildShadowOptions = {},
): Promise<ShadowBuild> {
  const errors = validateProfile(raw, today);
  if (Object.keys(errors).length > 0) throw new ProfileError(errors);
  const normalized = normalizeProfile(raw);
  const salt = randomHex(16);
  const commitment = await sha256Hex(salt + '|' + canonicalize(normalized));
  const rawFeatures = toFeatures(normalized, exactFeatures(normalized, today));
  const kMin = opts.kMin ?? DEFAULT_K_MIN;
  const preReport = assessAnonymity(rawFeatures, kMin);
  const shouldCoarsen = Boolean(opts.autoCoarsen && preReport.isSmallSet && rawFeatures.regionCode !== '00');
  const features = shouldCoarsen ? coarsenFeatures(rawFeatures) : rawFeatures;
  const anonymity = shouldCoarsen ? assessAnonymity(features, kMin) : preReport;
  return {
    payload: {
      v: 1,
      sessionId: randomHex(16),
      commitment,
      features,
    },
    salt,
    normalized,
    anonymity,
    coarsened: shouldCoarsen,
  };
}

/** Hash of the shadow content the server is expected to echo back in its receipt. */
export async function shadowHash(payload: ShadowPayload): Promise<string> {
  return sha256Hex(canonicalize(payload));
}

export interface Disclosure {
  fieldsTyped: number;
  fieldsWithheld: number;
  fieldsDerived: number;
  rawChars: number;
  bytesSent: number;
}

/** Plain, verifiable accounting of what was typed vs. what left the device. */
export function measureDisclosure(raw: RawProfile, payload: ShadowPayload, derivedKeys: string[], withheldKeys: string[]): Disclosure {
  const rawChars = Object.values(raw).reduce<number>((n, v) => n + String(v).length, 0);
  return {
    fieldsTyped: Object.keys(raw).length,
    fieldsWithheld: withheldKeys.length,
    fieldsDerived: derivedKeys.length,
    rawChars,
    bytesSent: new TextEncoder().encode(JSON.stringify(payload)).length,
  };
}
