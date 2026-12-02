import { describe, expect, it } from 'vitest';
import { assessAnonymity, coarsenFeatures } from './anonymity';
import { auditPayload } from './firewall';
import { classifyProfile } from './classify';
import { planExecution } from './policy';
import { referenceScore } from './reference';
import { scoreFeatures } from './scorecard';
import { buildFeatures, buildShadow, exactFeatures, emi, shadowHash } from './shadow';
import { mulberry32, syntheticProfile } from './synthetic';
import type { RawProfile } from './types';
import { makeSyntheticAadhaar } from './validators';

const TODAY = new Date(Date.UTC(2026, 11, 1));

const base: RawProfile = {
  fullName: 'Aarav Reddy',
  email: 'aarav.reddy42@example.test',
  phone: '9876543210',
  aadhaar: makeSyntheticAadhaar('23456789012'),
  pan: 'ABCPD1234E',
  dob: '1992-04-18',
  pincode: '522002',
  address: '12, Brodipet, Guntur',
  employmentType: 'salaried',
  yearsEmployed: 6,
  monthlyIncome: 82_000,
  monthlyObligations: 9_000,
  loanAmount: 600_000,
  tenureMonths: 60,
  loanPurpose: 'vehicle',
  notes: 'Call me on 98765 43210, my PAN is ABCPD1234E',
};

describe('shadow construction', () => {
  it('generalizes exact values into bands', () => {
    const f = buildFeatures(base, TODAY);
    expect(f).toMatchObject({
      incomeBand: '50to100k',
      ageBand: '25to34',
      regionCode: '52',
      employedBand: '3to7',
      employmentType: 'salaried',
      loanPurpose: 'vehicle',
      idChecks: { aadhaarValid: true, panValid: true },
    });
  });

  it('computes EMI correctly (sanity check against the closed form)', () => {
    expect(emi(100_000, 12, 12)).toBeCloseTo(8884.88, 1);
    expect(emi(120_000, 0, 12)).toBe(10_000);
  });

  it('never puts a raw value in the payload', async () => {
    const { payload } = await buildShadow(base, TODAY);
    const json = JSON.stringify(payload);
    for (const secret of [base.fullName, base.email, base.phone, base.aadhaar, base.pan, base.dob, base.address, '522002', '82000', '600000', '9000']) {
      expect(json).not.toContain(secret);
    }
    expect(auditPayload(payload, base).ok).toBe(true);
  });

  it('produces a stable hash and a fresh sessionId / commitment per build', async () => {
    const a = await buildShadow(base, TODAY);
    const b = await buildShadow(base, TODAY);
    expect(a.payload.sessionId).not.toBe(b.payload.sessionId);
    expect(a.payload.commitment).not.toBe(b.payload.commitment); // fresh salt
    expect(await shadowHash(a.payload)).toBe(await shadowHash(a.payload));
  });

  it('rejects invalid profiles', async () => {
    await expect(buildShadow({ ...base, dob: 'nope' }, TODAY)).rejects.toThrow(/Invalid profile/);
  });

  it('assesses anonymity against a synthetic cohort and coarsens small sets without changing score', async () => {
    const rare = { ...base, pincode: '110001' }; // regionCode '11' is absent from the synthetic cohort
    const rawReport = assessAnonymity(buildFeatures(rare, TODAY));
    expect(rawReport.isSmallSet).toBe(true);
    expect(rawReport.exactMatches).toBe(0);

    const built = await buildShadow(rare, TODAY, { autoCoarsen: true });
    expect(built.coarsened).toBe(true);
    expect(built.payload.features.regionCode).toBe('00');
    expect(built.anonymity.regionSuppressed).toBe(true);
    expect(scoreFeatures(built.payload.features)).toEqual(scoreFeatures(coarsenFeatures(buildFeatures(rare, TODAY))));
    expect(scoreFeatures(built.payload.features)).toEqual(scoreFeatures(buildFeatures(rare, TODAY)));
  });
});

describe('payload firewall', () => {
  it('blocks a payload that smuggles a raw identifier, name or amount', async () => {
    const { payload } = await buildShadow(base, TODAY);
    const leaks: Record<string, unknown>[] = [
      { ...payload, features: { ...payload.features, regionCode: '522002' } },
      { ...payload, features: { ...payload.features, loanPurpose: 'aarav' } },
      { ...payload, features: { ...payload.features, incomeBand: '82000' } },
      { ...payload, features: { ...payload.features, extra: base.pan } },
      { ...payload, extraTop: 1 },
    ];
    for (const bad of leaks) expect(auditPayload(bad, base).ok).toBe(false);
  });

  it('catches an email even if it is not the user’s own', async () => {
    const { payload } = await buildShadow(base, TODAY);
    const bad = { ...payload, features: { ...payload.features, regionCode: 'x@y.com' } };
    expect(auditPayload(bad, base).violations.join()).toMatch(/PII scanner/);
  });
});

describe('classification & policy', () => {
  it('upgrades free text that contains identifiers and always withholds it', () => {
    const notes = classifyProfile(base).find((f) => f.key === 'notes')!;
    expect(notes.sensitivity).toBe('DIRECT_IDENTIFIER');
    expect(notes.destination).toBe('LOCAL_ONLY');
    expect(notes.findingSummary).toMatchObject({ PHONE: 1, PAN: 1 });
  });

  it('never marks a direct identifier as SERVER_OK', () => {
    const bad = classifyProfile(base).filter((f) => f.sensitivity === 'DIRECT_IDENTIFIER' && f.destination === 'SERVER_OK');
    expect(bad).toHaveLength(0);
  });

  it('runs the scorecard remotely only when online and the firewall passed', () => {
    const where = (mode: 'online' | 'restricted' | 'offline', firewallOk = true) =>
      planExecution({ mode, firewallOk }).find((s) => s.id === 'score')!.where;
    expect(where('online')).toBe('REMOTE');
    expect(where('restricted')).toBe('LOCAL');
    expect(where('offline')).toBe('LOCAL');
    expect(where('online', false)).toBe('LOCAL');
    const pinned = planExecution({ mode: 'online' }).filter((s) => s.id !== 'score');
    expect(pinned.every((s) => s.where === 'LOCAL')).toBe(true);
  });
});

describe('scorecard', () => {
  it('approves a strong profile and declines a weak one', () => {
    expect(scoreFeatures(buildFeatures(base, TODAY)).decision).toBe('APPROVED');
    const weak = { ...base, monthlyIncome: 14_000, monthlyObligations: 8_000, loanAmount: 900_000, employmentType: 'other' as const, yearsEmployed: 0.3, loanPurpose: 'personal' as const };
    expect(scoreFeatures(buildFeatures(weak, TODAY)).decision).toBe('DECLINED');
  });

  it('routes a failed ID checksum to manual review', () => {
    const bad = { ...base, aadhaar: base.aadhaar.slice(0, 11) + ((Number(base.aadhaar[11]) + 1) % 10) };
    const r = scoreFeatures(buildFeatures(bad, TODAY));
    expect(r.decision).toBe('REFER');
    expect(r.flags).toContain('ID_CHECK_FAILED');
  });

  it('declines applicants under 18', () => {
    const r = scoreFeatures(buildFeatures({ ...base, dob: '2012-01-01' }, TODAY));
    expect(r.decision).toBe('DECLINED');
  });

  it('device and server share one implementation: identical shadow, identical result', () => {
    const f = buildFeatures(base, TODAY);
    expect(scoreFeatures(f)).toEqual(scoreFeatures(structuredClone(f)));
  });

  it('banded scorecard tracks the exact-value reference closely on synthetic data', () => {
    const rng = mulberry32(7);
    let agree = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const p = syntheticProfile(rng, TODAY);
      const exact = referenceScore(exactFeatures(p, TODAY)).decision;
      const banded = scoreFeatures(buildFeatures(p, TODAY)).decision;
      if (exact === banded) agree++;
    }
    expect(agree / n).toBeGreaterThan(0.75); // loose floor; real number printed by `npm run eval:utility`
  });
});
