import type { ShadowFeatures } from './scorecard';
import { buildFeatures } from './shadow';
import { mulberry32, syntheticProfile } from './synthetic';

export const SYNTHETIC_COHORT_SIZE = 3000;
export const DEFAULT_K_MIN = 5;
const COHORT_SEED = 20261201;
const COHORT_TODAY = new Date(Date.UTC(2026, 11, 1));

export interface AnonymityReport {
  cohortSize: number;
  kMin: number;
  /** Number of synthetic cohort applicants sharing the full quasi-identifier tuple (with regionCode). */
  exactMatches: number;
  /** Number of synthetic cohort applicants sharing the coarsened tuple (regionCode suppressed). */
  coarsenedMatches: number;
  /** Effective anonymity-set size for the features actually sent. */
  effectiveMatches: number;
  /** True when exactMatches < kMin (quasi-identifiers narrow the applicant down in the synthetic cohort). */
  isSmallSet: boolean;
  /** True when regionCode was suppressed to '00' to widen the anonymity set. */
  regionSuppressed: boolean;
}

interface CohortIndex {
  withRegion: Map<string, number>;
  withoutRegion: Map<string, number>;
}

let cachedIndex: CohortIndex | null = null;

function withRegionKey(f: ShadowFeatures): string {
  return `${f.incomeBand}|${f.ageBand}|${f.regionCode}|${f.employmentType}|${f.employedBand}`;
}

function withoutRegionKey(f: ShadowFeatures): string {
  return `${f.incomeBand}|${f.ageBand}|${f.employmentType}|${f.employedBand}`;
}

function getCohortIndex(): CohortIndex {
  if (cachedIndex) return cachedIndex;
  const rng = mulberry32(COHORT_SEED);
  const withRegion = new Map<string, number>();
  const withoutRegion = new Map<string, number>();
  for (let i = 0; i < SYNTHETIC_COHORT_SIZE; i++) {
    const f = buildFeatures(syntheticProfile(rng, COHORT_TODAY), COHORT_TODAY);
    const k1 = withRegionKey(f);
    withRegion.set(k1, (withRegion.get(k1) ?? 0) + 1);
    const k2 = withoutRegionKey(f);
    withoutRegion.set(k2, (withoutRegion.get(k2) ?? 0) + 1);
  }
  cachedIndex = { withRegion, withoutRegion };
  return cachedIndex;
}

/** Suppress the 2-digit postal circle to '00' to enlarge small anonymity sets without changing the score. */
export function coarsenFeatures(features: ShadowFeatures): ShadowFeatures {
  return { ...features, regionCode: '00' };
}

/**
 * Measure how many profiles in a 3,000-applicant synthetic cohort share the
 * same quasi-identifier combination (income, age, region, employment type & tenure).
 * This highlights residual re-identification risk on the user's own device.
 */
export function assessAnonymity(features: ShadowFeatures, kMin: number = DEFAULT_K_MIN): AnonymityReport {
  const index = getCohortIndex();
  const regionSuppressed = features.regionCode === '00';
  const exactMatches = index.withRegion.get(withRegionKey(features)) ?? 0;
  const coarsenedMatches = index.withoutRegion.get(withoutRegionKey(features)) ?? 0;
  const effectiveMatches = regionSuppressed ? coarsenedMatches : exactMatches;
  return {
    cohortSize: SYNTHETIC_COHORT_SIZE,
    kMin,
    exactMatches,
    coarsenedMatches,
    effectiveMatches,
    isSmallSet: effectiveMatches < kMin,
    regionSuppressed,
  };
}
