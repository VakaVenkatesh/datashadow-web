import { EMPLOYMENT_TYPES, LOAN_PURPOSES, type RawProfile } from './types';
import { makeSyntheticAadhaar } from './validators';

/** Small seeded PRNG so evals and tests are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Aarav', 'Diya', 'Rohan', 'Ananya', 'Vikram', 'Meera', 'Karthik', 'Sneha', 'Arjun', 'Priya', 'Ishaan', 'Kavya'];
const LAST = ['Reddy', 'Sharma', 'Iyer', 'Patel', 'Nair', 'Gupta', 'Rao', 'Verma', 'Das', 'Menon'];
const CITIES = ['Guntur', 'Vijayawada', 'Hyderabad', 'Chennai', 'Pune', 'Bengaluru'];
const PIN_PREFIX = ['52', '52', '50', '60', '41', '56'];
const PAN_TYPES = 'PCHFATBLGJ';
const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}
function digits(rng: () => number, n: number, first?: string): string {
  let s = '';
  for (let i = 0; i < n; i++) s += first && i === 0 ? pick(rng, first.split('')) : String(Math.floor(rng() * 10));
  return s;
}
function normal(rng: () => number): number {
  const u = Math.max(rng(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** A fully synthetic, internally consistent applicant. All identifiers are fake but checksum-valid. */
export function syntheticProfile(rng: () => number, today: Date = new Date()): RawProfile {
  const first = pick(rng, FIRST);
  const last = pick(rng, LAST);
  const ci = Math.floor(rng() * CITIES.length);
  const age = 21 + Math.floor(rng() * 42);
  const dobYear = today.getUTCFullYear() - age;
  const dob = `${dobYear}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`;
  const income = Math.max(8_000, Math.round(Math.exp(10.6 + 0.75 * normal(rng)) / 500) * 500);
  const phone = digits(rng, 10, '6789');
  const pan = Array.from({ length: 3 }, () => pick(rng, L.split(''))).join('') + pick(rng, PAN_TYPES.split('')) + pick(rng, L.split('')) + digits(rng, 4) + pick(rng, L.split(''));
  const aadhaar = makeSyntheticAadhaar(digits(rng, 11, '23456789'));
  const pincode = PIN_PREFIX[ci]! + digits(rng, 4);
  const withPii = rng() < 0.5;
  return {
    fullName: `${first} ${last}`,
    email: `${first}.${last}${Math.floor(rng() * 90 + 10)}@example.test`.toLowerCase(),
    phone,
    aadhaar,
    pan,
    dob,
    pincode,
    address: `${Math.floor(rng() * 200) + 1}, ${pick(rng, ['MG Road', 'Brodipet', 'Park Street', 'Lake View'])}, ${CITIES[ci]}`,
    employmentType: pick(rng, [...EMPLOYMENT_TYPES, 'salaried', 'salaried'] as const),
    yearsEmployed: Math.round(rng() * Math.max(1, age - 21) * 10) / 10,
    monthlyIncome: income,
    // Skewed toward modest obligations and loans so the population contains a
    // meaningful share of approvals, referrals and declines (not ~all declines).
    monthlyObligations: Math.round((income * rng() * rng() * 0.6) / 500) * 500,
    loanAmount: Math.max(20_000, Math.round((income * 12 * (0.1 + 2.4 * rng() * rng())) / 5000) * 5000),
    tenureMonths: pick(rng, [12, 24, 36, 60, 84, 120]),
    loanPurpose: pick(rng, LOAN_PURPOSES),
    notes: withPii
      ? `Call me on ${phone.slice(0, 5)} ${phone.slice(5)}, my PAN is ${pan} and my name is ${first} ${last}. Mail ${first.toLowerCase()}@example.test`
      : 'Prefer a call after 6pm.',
  };
}
