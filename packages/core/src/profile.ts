import {
  EMPLOYMENT_TYPES,
  LOAN_PURPOSES,
  type RawKey,
  type RawProfile,
} from './types';
import {
  ageOn,
  emailValid,
  normalizePhone,
  phoneValid,
  pincodeValid,
  stripSeparators,
} from './validators';

export type ProfileErrors = Partial<Record<RawKey, string>>;

export function normalizeProfile(p: RawProfile): RawProfile {
  return {
    ...p,
    fullName: p.fullName.trim(),
    email: p.email.trim(),
    phone: normalizePhone(p.phone),
    aadhaar: stripSeparators(p.aadhaar),
    pan: p.pan.trim().toUpperCase(),
    dob: p.dob.trim(),
    pincode: p.pincode.trim(),
    address: p.address.trim(),
    notes: p.notes.trim(),
  };
}

/**
 * Format-level validation only. A wrong Aadhaar/PAN *checksum* is deliberately
 * not an error here: it is a locally computed fact that becomes a derived
 * flag, and the scorecard routes it to manual review.
 */
export function validateProfile(raw: RawProfile, today: Date = new Date()): ProfileErrors {
  const p = normalizeProfile(raw);
  const e: ProfileErrors = {};
  if (p.fullName.length < 2) e.fullName = 'Enter a name';
  if (!emailValid(p.email)) e.email = 'Enter a valid email';
  if (!phoneValid(p.phone)) e.phone = 'Enter a 10-digit Indian mobile number';
  if (!/^\d{12}$/.test(p.aadhaar)) e.aadhaar = 'Aadhaar is 12 digits';
  if (!/^[A-Z0-9]{10}$/.test(p.pan)) e.pan = 'PAN is 10 characters';
  const age = ageOn(p.dob, today);
  if (Number.isNaN(age)) e.dob = 'Enter a valid past date';
  if (!pincodeValid(p.pincode)) e.pincode = 'PIN code is 6 digits';
  if (!EMPLOYMENT_TYPES.includes(p.employmentType)) e.employmentType = 'Choose one';
  if (!LOAN_PURPOSES.includes(p.loanPurpose)) e.loanPurpose = 'Choose one';
  if (!(p.yearsEmployed >= 0 && p.yearsEmployed <= 60)) e.yearsEmployed = '0 to 60';
  if (!(p.monthlyIncome > 0 && p.monthlyIncome <= 100_000_000)) e.monthlyIncome = 'Enter monthly income';
  if (!(p.monthlyObligations >= 0 && p.monthlyObligations <= 100_000_000)) e.monthlyObligations = '0 or more';
  if (!(p.loanAmount > 0 && p.loanAmount <= 1_000_000_000)) e.loanAmount = 'Enter an amount';
  if (!(Number.isInteger(p.tenureMonths) && p.tenureMonths >= 1 && p.tenureMonths <= 360))
    e.tenureMonths = '1 to 360 months';
  return e;
}

export class ProfileError extends Error {
  constructor(public errors: ProfileErrors) {
    super('Invalid profile: ' + Object.keys(errors).join(', '));
    this.name = 'ProfileError';
  }
}
