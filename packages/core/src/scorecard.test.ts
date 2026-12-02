import { describe, expect, it } from 'vitest';
import { THRESHOLDS, isValidThresholds, scoreFeatures } from './scorecard';
import { buildFeatures } from './shadow';
import type { RawProfile } from './types';
import { makeSyntheticAadhaar } from './validators';

const TODAY = new Date(Date.UTC(2026, 11, 1));

const borderlineProfile: RawProfile = {
  fullName: 'Priya Rao',
  email: 'priya@example.test',
  phone: '9012345678',
  aadhaar: makeSyntheticAadhaar('56789034567'),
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
  notes: '',
};

describe('configurable scorecard thresholds', () => {
  it('reproduces default THRESHOLDS behaviour when config is omitted', () => {
    const f = buildFeatures(borderlineProfile, TODAY);
    expect(scoreFeatures(f)).toEqual(scoreFeatures(f, THRESHOLDS));
  });

  it('changes decisions when custom thresholds are supplied', () => {
    const f = buildFeatures(borderlineProfile, TODAY);
    const baseline = scoreFeatures(f);
    expect(baseline.decision).toBe('REFER');

    const lenient = scoreFeatures(f, { approve: baseline.score, refer: 30 });
    expect(lenient.decision).toBe('APPROVED');
    expect(lenient.score).toBe(baseline.score);

    const strict = scoreFeatures(f, { approve: 90, refer: baseline.score + 1 });
    expect(strict.decision).toBe('DECLINED');
  });

  it('validates threshold ranges', () => {
    expect(isValidThresholds({ approve: 60, refer: 40 })).toBe(true);
    expect(isValidThresholds({ approve: 50, refer: 50 })).toBe(false);
    expect(isValidThresholds({ approve: 40, refer: 60 })).toBe(false);
    expect(isValidThresholds({ approve: 101, refer: 40 })).toBe(false);
    expect(isValidThresholds({ approve: 60, refer: -1 })).toBe(false);
  });
});
