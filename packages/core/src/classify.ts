import { profileContextDetector, scanForPII, summarizeSpans, type Detector, regexDetector, type PIISpan } from './detect';
import type { Destination, Handling, RawKey, RawProfile, Sensitivity } from './types';

export interface FieldRule {
  key: RawKey;
  label: string;
  sensitivity: Sensitivity;
  handling: Handling;
  rationale: string;
}

/**
 * The classification catalog. Handling is chosen by data-minimization: a field
 * leaves the device only to the extent the eligibility computation needs it.
 */
export const FIELD_CATALOG: readonly FieldRule[] = [
  { key: 'fullName', label: 'Full name', sensitivity: 'DIRECT_IDENTIFIER', handling: 'WITHHOLD', rationale: 'Identifies a person on its own; the scorecard does not need it.' },
  { key: 'email', label: 'Email', sensitivity: 'DIRECT_IDENTIFIER', handling: 'WITHHOLD', rationale: 'Direct contact identifier; not needed for scoring.' },
  { key: 'phone', label: 'Mobile', sensitivity: 'DIRECT_IDENTIFIER', handling: 'WITHHOLD', rationale: 'Direct contact identifier; not needed for scoring.' },
  { key: 'aadhaar', label: 'Aadhaar', sensitivity: 'DIRECT_IDENTIFIER', handling: 'DERIVE', rationale: 'Government ID. Checksum is verified locally; only a valid/invalid flag leaves.' },
  { key: 'pan', label: 'PAN', sensitivity: 'DIRECT_IDENTIFIER', handling: 'DERIVE', rationale: 'Tax ID. Format is verified locally; only a valid/invalid flag leaves.' },
  { key: 'dob', label: 'Date of birth', sensitivity: 'QUASI_IDENTIFIER', handling: 'GENERALIZE', rationale: 'Quasi-identifier. Age is computed locally and only an age band leaves.' },
  { key: 'pincode', label: 'PIN code', sensitivity: 'QUASI_IDENTIFIER', handling: 'GENERALIZE', rationale: 'Quasi-identifier. Only the 2-digit postal circle prefix leaves.' },
  { key: 'address', label: 'Address', sensitivity: 'QUASI_IDENTIFIER', handling: 'WITHHOLD', rationale: 'Street-level location is never needed for scoring.' },
  { key: 'employmentType', label: 'Employment type', sensitivity: 'NON_SENSITIVE', handling: 'PASS', rationale: 'Coarse category used directly by the scorecard.' },
  { key: 'yearsEmployed', label: 'Years employed', sensitivity: 'QUASI_IDENTIFIER', handling: 'GENERALIZE', rationale: 'Only a tenure band leaves.' },
  { key: 'monthlyIncome', label: 'Monthly income', sensitivity: 'SENSITIVE_FINANCIAL', handling: 'GENERALIZE', rationale: 'Exact income stays local; only an income band leaves.' },
  { key: 'monthlyObligations', label: 'Existing EMIs', sensitivity: 'SENSITIVE_FINANCIAL', handling: 'DERIVE', rationale: 'Folded locally into a post-loan obligation ratio band.' },
  { key: 'loanAmount', label: 'Loan amount', sensitivity: 'SENSITIVE_FINANCIAL', handling: 'DERIVE', rationale: 'Folded locally into loan-to-income and obligation-ratio bands.' },
  { key: 'tenureMonths', label: 'Tenure', sensitivity: 'NON_SENSITIVE', handling: 'DERIVE', rationale: 'Used locally to estimate the EMI; the raw tenure is not sent.' },
  { key: 'loanPurpose', label: 'Loan purpose', sensitivity: 'NON_SENSITIVE', handling: 'PASS', rationale: 'Coarse category used directly by the scorecard.' },
  { key: 'notes', label: 'Notes (free text)', sensitivity: 'QUASI_IDENTIFIER', handling: 'WITHHOLD', rationale: 'Free text routinely contains PII. It is scanned locally and never sent.' },
];

export interface FieldClassification extends FieldRule {
  destination: Destination;
  findings: PIISpan[];
  findingSummary: Record<string, number>;
}

function destinationFor(h: Handling): Destination {
  switch (h) {
    case 'WITHHOLD':
      return 'LOCAL_ONLY';
    case 'PASS':
      return 'SERVER_OK';
    default:
      return 'DERIVED_TO_SERVER';
  }
}

/** Classify every field of the profile. Free-text fields are scanned for PII. */
export function classifyProfile(
  raw: RawProfile,
  detectors?: Detector[],
): FieldClassification[] {
  const activeDetectors = detectors ?? [regexDetector, profileContextDetector(raw)];
  return FIELD_CATALOG.map((rule) => {
    const value = raw[rule.key];
    const isText = typeof value === 'string';
    const findings = isText && (rule.key === 'notes' || rule.key === 'address') ? scanForPII(value, activeDetectors) : [];
    // Free text that actually contains an identifier is upgraded.
    const sensitivity: Sensitivity =
      findings.length > 0 ? 'DIRECT_IDENTIFIER' : rule.sensitivity;
    return {
      ...rule,
      sensitivity,
      destination: destinationFor(rule.handling),
      findings,
      findingSummary: summarizeSpans(findings),
    };
  });
}
