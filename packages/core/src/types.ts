export const EMPLOYMENT_TYPES = ['salaried', 'business', 'self_employed', 'other'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const LOAN_PURPOSES = ['home', 'vehicle', 'education', 'business', 'personal'] as const;
export type LoanPurpose = (typeof LOAN_PURPOSES)[number];

/** Everything a user types into the loan form. Never leaves the browser. */
export interface RawProfile {
  fullName: string;
  email: string;
  phone: string;
  aadhaar: string;
  pan: string;
  dob: string; // YYYY-MM-DD
  pincode: string;
  address: string;
  employmentType: EmploymentType;
  yearsEmployed: number;
  monthlyIncome: number;
  monthlyObligations: number;
  loanAmount: number;
  tenureMonths: number;
  loanPurpose: LoanPurpose;
  notes: string;
}

export type RawKey = keyof RawProfile;

export type Sensitivity =
  | 'DIRECT_IDENTIFIER' // identifies a person on its own
  | 'QUASI_IDENTIFIER' // identifying in combination with other data
  | 'SENSITIVE_FINANCIAL' // not identifying, but private
  | 'NON_SENSITIVE';

/** What the engine does with a field before anything is sent. */
export type Handling =
  | 'WITHHOLD' // never leaves the device in any form
  | 'DERIVE' // only a locally computed fact about it leaves (e.g. "checksum valid")
  | 'GENERALIZE' // only a coarse band leaves
  | 'PASS'; // categorical, non-sensitive, sent as-is

export type Destination = 'LOCAL_ONLY' | 'DERIVED_TO_SERVER' | 'SERVER_OK';

export type Decision = 'APPROVED' | 'REFER' | 'DECLINED';

export type NetworkMode = 'online' | 'restricted' | 'offline';
