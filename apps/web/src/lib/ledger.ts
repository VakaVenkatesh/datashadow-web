import {
  AGE_BANDS,
  ASSUMED_RATE_PCT,
  EMPLOYED_BANDS,
  INCOME_BANDS,
  LTI_BANDS,
  POST_LOAN_FOIR_BANDS,
  ageOn,
  aadhaarValid,
  classifyProfile,
  emi,
  normalizeProfile,
  panValid,
  pickBand,
  pincodeValid,
  type Destination,
  type Handling,
  type RawProfile,
  type Sensitivity,
} from '@datashadow/core';

export interface LedgerRow {
  key: string;
  label: string;
  /** what the user typed, for display on their own screen only */
  typed: string;
  destination: Destination;
  sensitivity: Sensitivity;
  handling: Handling;
  /** short plain-language statement of what happens to the field */
  tag: string;
  /** exactly what leaves the device for this field, or null when nothing does */
  sent: string | null;
  rationale: string;
  /** e.g. "2 identifiers found inside: phone, PAN" */
  findings: string;
}

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

function tagFor(handling: Handling, key: string): string {
  switch (handling) {
    case 'WITHHOLD':
      return 'stays on this device';
    case 'DERIVE':
      return key === 'aadhaar' || key === 'pan' ? 'only valid / invalid leaves' : 'folded into a ratio band';
    case 'GENERALIZE':
      return 'only a band leaves';
    case 'PASS':
      return 'sent as chosen';
  }
}

const FINDING_NAMES: Record<string, string> = {
  EMAIL: 'email',
  PAN: 'PAN',
  AADHAAR: 'Aadhaar',
  CARD: 'card number',
  PHONE: 'phone',
  DOB: 'date of birth',
  NAME: 'name',
  PINCODE: 'PIN code',
};

/**
 * Live, field-by-field account of what the server would receive for the
 * current form contents. Works on partially filled forms.
 */
export function buildLedger(input: RawProfile, today: Date = new Date()): LedgerRow[] {
  const raw = normalizeProfile(input);
  const classes = classifyProfile(raw);
  const income = raw.monthlyIncome;
  const haveRatios = income > 0 && raw.loanAmount > 0 && raw.tenureMonths > 0;
  const foirPct = haveRatios
    ? ((raw.monthlyObligations + emi(raw.loanAmount, ASSUMED_RATE_PCT, raw.tenureMonths)) / income) * 100
    : NaN;
  const lti = income > 0 && raw.loanAmount > 0 ? raw.loanAmount / (income * 12) : NaN;
  const age = ageOn(raw.dob, today);

  const sent: Record<string, string | null> = {
    fullName: null,
    email: null,
    phone: null,
    address: null,
    notes: null,
    aadhaar: raw.aadhaar.length === 12 ? `Aadhaar check: ${aadhaarValid(raw.aadhaar) ? 'valid' : 'invalid'}` : '…',
    pan: raw.pan.length === 10 ? `PAN check: ${panValid(raw.pan) ? 'valid' : 'invalid'}` : '…',
    dob: Number.isNaN(age) ? '…' : `age ${pickBand(AGE_BANDS, age).label}`,
    pincode: pincodeValid(raw.pincode) ? `postal circle ${raw.pincode.slice(0, 2)}` : '…',
    employmentType: raw.employmentType.replace('_', ' '),
    yearsEmployed: `employed ${pickBand(EMPLOYED_BANDS, raw.yearsEmployed).label}`,
    monthlyIncome: income > 0 ? `income ${pickBand(INCOME_BANDS, income).label} a month` : '…',
    monthlyObligations: haveRatios ? `obligations after loan ${pickBand(POST_LOAN_FOIR_BANDS, foirPct).label} of income` : '…',
    loanAmount: Number.isNaN(lti) ? '…' : `loan ${pickBand(LTI_BANDS, lti).label} annual income`,
    tenureMonths: 'used here to estimate EMI; not sent',
    loanPurpose: raw.loanPurpose,
  };

  return classes.map((c) => {
    const v = raw[c.key];
    const typed =
      typeof v === 'number'
        ? c.key === 'yearsEmployed' || c.key === 'tenureMonths'
          ? String(v)
          : inr(v)
        : String(v);
    const f = Object.entries(c.findingSummary);
    return {
      key: c.key,
      label: c.label,
      typed,
      destination: c.destination,
      sensitivity: c.sensitivity,
      handling: c.handling,
      tag: tagFor(c.handling, c.key),
      sent: sent[c.key] ?? null,
      rationale: c.rationale,
      findings: f.length
        ? `${c.findings.length} identifier${c.findings.length > 1 ? 's' : ''} found inside: ${f.map(([k]) => FINDING_NAMES[k] ?? k).join(', ')}`
        : '',
    };
  });
}
