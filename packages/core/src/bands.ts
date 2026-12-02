/**
 * Generalization bands. These are the ONLY granularity at which a numeric
 * quantity is ever allowed to leave the device. `mid` is the representative
 * value used when interpolating the reference (exact-value) model.
 */
export interface Band {
  key: string;
  label: string;
  /** exclusive upper bound */
  upTo: number;
  mid: number;
}

export function pickBand<T extends readonly Band[]>(bands: T, v: number): T[number] {
  for (const b of bands) if (v < b.upTo) return b;
  return bands[bands.length - 1]!;
}

export function bandKeys<T extends readonly Band[]>(bands: T): T[number]['key'][] {
  return bands.map((b) => b.key);
}

export function bandIndex(bands: readonly Band[], key: string): number {
  return bands.findIndex((b) => b.key === key);
}

/** Monthly income in INR. */
export const INCOME_BANDS = [
  { key: 'lt15k', label: '< ₹15k', upTo: 15_000, mid: 10_000 },
  { key: '15to25k', label: '₹15–25k', upTo: 25_000, mid: 20_000 },
  { key: '25to50k', label: '₹25–50k', upTo: 50_000, mid: 37_500 },
  { key: '50to100k', label: '₹50k–1L', upTo: 100_000, mid: 75_000 },
  { key: '100to200k', label: '₹1–2L', upTo: 200_000, mid: 150_000 },
  { key: 'gte200k', label: '≥ ₹2L', upTo: Infinity, mid: 250_000 },
] as const satisfies readonly Band[];

/** (existing obligations + estimated new EMI) / monthly income, in percent. */
export const POST_LOAN_FOIR_BANDS = [
  { key: 'lt20', label: '< 20%', upTo: 20, mid: 10 },
  { key: '20to35', label: '20–35%', upTo: 35, mid: 27.5 },
  { key: '35to50', label: '35–50%', upTo: 50, mid: 42.5 },
  { key: '50to65', label: '50–65%', upTo: 65, mid: 57.5 },
  { key: 'gte65', label: '≥ 65%', upTo: Infinity, mid: 75 },
] as const satisfies readonly Band[];

/** Requested loan amount as a multiple of annual income. */
export const LTI_BANDS = [
  { key: 'lt0_5', label: '< 0.5x', upTo: 0.5, mid: 0.25 },
  { key: '0_5to1', label: '0.5–1x', upTo: 1, mid: 0.75 },
  { key: '1to2', label: '1–2x', upTo: 2, mid: 1.5 },
  { key: '2to4', label: '2–4x', upTo: 4, mid: 3 },
  { key: 'gte4', label: '≥ 4x', upTo: Infinity, mid: 5 },
] as const satisfies readonly Band[];

export const AGE_BANDS = [
  { key: 'lt18', label: 'under 18', upTo: 18, mid: 16 },
  { key: '18to24', label: '18–24', upTo: 25, mid: 21 },
  { key: '25to34', label: '25–34', upTo: 35, mid: 29.5 },
  { key: '35to44', label: '35–44', upTo: 45, mid: 39.5 },
  { key: '45to54', label: '45–54', upTo: 55, mid: 49.5 },
  { key: '55to64', label: '55–64', upTo: 65, mid: 59.5 },
  { key: '65plus', label: '65+', upTo: Infinity, mid: 70 },
] as const satisfies readonly Band[];

export const EMPLOYED_BANDS = [
  { key: 'lt1', label: '< 1 yr', upTo: 1, mid: 0.5 },
  { key: '1to3', label: '1–3 yrs', upTo: 3, mid: 2 },
  { key: '3to7', label: '3–7 yrs', upTo: 7, mid: 5 },
  { key: 'gte7', label: '7+ yrs', upTo: Infinity, mid: 10 },
] as const satisfies readonly Band[];

export type IncomeBand = (typeof INCOME_BANDS)[number]['key'];
export type FoirBand = (typeof POST_LOAN_FOIR_BANDS)[number]['key'];
export type LtiBand = (typeof LTI_BANDS)[number]['key'];
export type AgeBand = (typeof AGE_BANDS)[number]['key'];
export type EmployedBand = (typeof EMPLOYED_BANDS)[number]['key'];
