import { describe, expect, it } from 'vitest';
import { buildFeatures, scoreFeatures, validateProfile } from '@datashadow/core';
import { buildLedger } from './ledger';
import { PERSONAS } from './personas';

const persona = (id: string) => PERSONAS.find((p) => p.id === id)!;

describe('demo applicants', () => {
  it('are all valid forms', () => {
    for (const p of PERSONAS) expect(validateProfile(p.profile)).toEqual({});
  });

  it('produce four different, explainable outcomes', () => {
    const decide = (id: string) => scoreFeatures(buildFeatures(persona(id).profile));
    expect(decide('steady').decision).toBe('APPROVED');
    expect(decide('stretch').decision).toBe('DECLINED');
    expect(decide('borderline').decision).toBe('REFER');
    const typo = decide('typo');
    expect(typo.decision).toBe('REFER');
    expect(typo.flags).toContain('ID_CHECK_FAILED');
  });
});

describe('disclosure ledger', () => {
  const rows = buildLedger(persona('steady').profile);

  it('accounts for all 16 fields', () => {
    expect(rows).toHaveLength(16);
  });

  it('keeps names, contacts, address and free text on the device', () => {
    const stays = rows.filter((r) => r.destination === 'LOCAL_ONLY').map((r) => r.key).sort();
    expect(stays).toEqual(['address', 'email', 'fullName', 'notes', 'phone']);
    for (const r of rows.filter((x) => x.destination === 'LOCAL_ONLY')) expect(r.sent).toBeNull();
  });

  it('never shows a raw value in the "server receives" column', () => {
    const p = persona('steady').profile;
    const secrets = [p.fullName, p.email, p.phone, p.aadhaar, p.pan, p.dob, p.pincode, p.address, String(p.monthlyIncome), String(p.loanAmount)];
    const sentText = rows.map((r) => r.sent ?? '').join(' | ');
    for (const s of secrets) expect(sentText).not.toContain(s);
  });

  it('flags identifiers hidden in free text', () => {
    const notes = rows.find((r) => r.key === 'notes')!;
    expect(notes.findings).toMatch(/phone/);
    expect(notes.findings).toMatch(/PAN/);
  });

  it('works on a half-filled form without throwing', () => {
    const empty = { ...persona('steady').profile, dob: '', pincode: '', monthlyIncome: 0, loanAmount: 0, aadhaar: '12', pan: '' };
    expect(() => buildLedger(empty)).not.toThrow();
    expect(buildLedger(empty).find((r) => r.key === 'monthlyIncome')!.sent).toBe('…');
  });
});
