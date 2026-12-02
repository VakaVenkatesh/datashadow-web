import { makeSyntheticAadhaar, type RawProfile } from '@datashadow/core';

export interface Persona {
  id: string;
  name: string;
  blurb: string;
  profile: RawProfile;
}

const ok = (first11: string) => makeSyntheticAadhaar(first11);
const bad = (first11: string) => {
  const a = makeSyntheticAadhaar(first11);
  return a.slice(0, 11) + ((Number(a[11]) + 1) % 10);
};

/** Entirely fictional applicants. Every identifier is fake (checksum-valid where noted). */
export const PERSONAS: Persona[] = [
  {
    id: 'steady',
    name: 'Meera Nair',
    blurb: 'Steady salaried income, modest vehicle loan',
    profile: {
      fullName: 'Meera Nair',
      email: 'meera.nair27@example.test',
      phone: '9876543210',
      aadhaar: ok('34567812345'),
      pan: 'KLMPR4821F',
      dob: '1992-03-14',
      pincode: '522002',
      address: '14, Brodipet, Guntur',
      employmentType: 'salaried',
      yearsEmployed: 8,
      monthlyIncome: 95_000,
      monthlyObligations: 8_000,
      loanAmount: 500_000,
      tenureMonths: 48,
      loanPurpose: 'vehicle',
      notes: 'Please call after 6pm on 98765 43210. My PAN is KLMPR4821F.',
    },
  },
  {
    id: 'stretch',
    name: 'Karthik Das',
    blurb: 'Young business, heavy EMIs, large personal loan',
    profile: {
      fullName: 'Karthik Das',
      email: 'karthik.das9@example.test',
      phone: '9123456780',
      aadhaar: ok('45678923456'),
      pan: 'DEFPA1234G',
      dob: '1998-09-02',
      pincode: '500081',
      address: '7, Lake View, Hyderabad',
      employmentType: 'self_employed',
      yearsEmployed: 1.5,
      monthlyIncome: 28_000,
      monthlyObligations: 9_000,
      loanAmount: 600_000,
      tenureMonths: 60,
      loanPurpose: 'personal',
      notes: '',
    },
  },
  {
    id: 'borderline',
    name: 'Priya Rao',
    blurb: 'Established business owner, large loan: close to the line',
    profile: {
      fullName: 'Priya Rao',
      email: 'priya.rao61@example.test',
      phone: '9012345678',
      aadhaar: ok('56789034567'),
      pan: 'QRSPB5678H',
      dob: '1985-06-21',
      pincode: '600017',
      address: '22, Park Street, Chennai',
      employmentType: 'business',
      yearsEmployed: 4,
      monthlyIncome: 60_000,
      monthlyObligations: 12_000,
      loanAmount: 1_000_000,
      tenureMonths: 60,
      loanPurpose: 'business',
      notes: 'Reach my accountant at ca.office@example.test',
    },
  },
  {
    id: 'typo',
    name: 'Rohan Verma',
    blurb: 'Strong profile, but one Aadhaar digit is mistyped',
    profile: {
      fullName: 'Rohan Verma',
      email: 'rohan.verma18@example.test',
      phone: '9988776655',
      aadhaar: bad('67890145678'),
      pan: 'TUVPC9012J',
      dob: '1990-11-05',
      pincode: '411001',
      address: '3, MG Road, Pune',
      employmentType: 'salaried',
      yearsEmployed: 9,
      monthlyIncome: 110_000,
      monthlyObligations: 10_000,
      loanAmount: 700_000,
      tenureMonths: 60,
      loanPurpose: 'home',
      notes: '',
    },
  },
];
