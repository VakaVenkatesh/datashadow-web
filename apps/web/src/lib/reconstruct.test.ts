import { describe, expect, it } from 'vitest';
import { buildShadow, scoreFeatures } from '@datashadow/core';
import { PERSONAS } from './personas';
import { reconstructResult } from './reconstruct';

const TODAY = new Date(Date.UTC(2026, 11, 1));

describe('local result reconstruction', () => {
  it('hydrates generic band results with withheld name and exact local figures', async () => {
    const meera = PERSONAS[0]!.profile;
    const { payload, normalized } = await buildShadow(meera, TODAY);
    const result = scoreFeatures(payload.features);
    const report = reconstructResult(normalized, payload, result, TODAY);

    expect(report.applicantName).toBe(meera.fullName);
    expect(report.summary).toContain('Meera Nair');
    expect(report.summary).toContain('5,00,000');
    expect(report.idDiagnostic).toBeNull();
    expect(report.factors.find((f) => f.factor === 'income')?.localContext).toContain('95,000');
    expect(report.factors.find((f) => f.factor === 'foir')?.localContext).toContain('% of income');
  });

  it('explains local ID check failures without exposing the ID number', async () => {
    const rohan = PERSONAS[3]!.profile;
    const { payload, normalized } = await buildShadow(rohan, TODAY);
    const result = scoreFeatures(payload.features);
    const report = reconstructResult(normalized, payload, result, TODAY);

    expect(report.idDiagnostic).toMatch(/Aadhaar failed the local Verhoeff checksum/);
    expect(report.idDiagnostic).not.toContain(rohan.aadhaar);
  });
});
