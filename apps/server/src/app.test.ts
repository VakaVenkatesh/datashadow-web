import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildFeatures,
  buildShadow,
  makeSyntheticAadhaar,
  scanForPII,
  scoreFeatures,
  shadowHash,
  type RawProfile,
} from '@datashadow/core';
import { createApp } from './app';

const profile: RawProfile = {
  fullName: 'Diya Sharma',
  email: 'diya.sharma31@example.test',
  phone: '9123456780',
  aadhaar: makeSyntheticAadhaar('34567890123'),
  pan: 'ABCPD1234E',
  dob: '1990-07-09',
  pincode: '500081',
  address: '4, Lake View, Hyderabad',
  employmentType: 'salaried',
  yearsEmployed: 8,
  monthlyIncome: 120_000,
  monthlyObligations: 15_000,
  loanAmount: 800_000,
  tenureMonths: 60,
  loanPurpose: 'home',
  notes: 'Reach me at diya.sharma31@example.test',
};

let server: Server;
let base = '';
let offBase = '';
let offServer: Server;

async function post(url: string, body: unknown, b = base) {
  const r = await fetch(b + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json()) as any };
}

beforeAll(async () => {
  server = createApp({ demoMode: true }).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  offServer = createApp({ demoMode: false }).listen(0);
  offBase = `http://127.0.0.1:${(offServer.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  offServer.close();
});

describe('POST /api/score/shadow', () => {
  it('returns the same decision as the on-device scorecard, plus a verifiable receipt', async () => {
    const { payload } = await buildShadow(profile);
    const r = await post('/api/score/shadow', payload);
    expect(r.status).toBe(200);
    const local = scoreFeatures(buildFeatures(profile));
    expect(r.json.decision).toBe(local.decision);
    expect(r.json.score).toBe(local.score);
    expect(r.json.receipt.shadowHash).toBe(await shadowHash(payload));
    expect(r.json.receipt.evaluatedOn).toBe('server');
  });

  it('rejects unknown keys and never echoes submitted values', async () => {
    const { payload } = await buildShadow(profile);
    const smuggled = { ...payload, features: { ...payload.features, secret: profile.pan } };
    const r = await post('/api/score/shadow', smuggled);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).not.toContain(profile.pan);
  });

  it('rejects a raw profile posted to the shadow endpoint', async () => {
    const r = await post('/api/score/shadow', profile);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).not.toContain(profile.aadhaar);
  });

  it('rejects values outside the enums', async () => {
    const { payload } = await buildShadow(profile);
    const bad = { ...payload, features: { ...payload.features, incomeBand: '120000' } };
    expect((await post('/api/score/shadow', bad)).status).toBe(400);
  });

  it('rejects oversized bodies', async () => {
    const r = await post('/api/score/shadow', { pad: 'x'.repeat(40_000) });
    expect(r.status).toBe(413);
  });
});

describe('breach simulation', () => {
  it('shows PII in the traditional store and none in the shadow store', async () => {
    await post('/api/reset', {});
    const { payload } = await buildShadow(profile);
    expect((await post('/api/score/shadow', payload)).status).toBe(200);
    expect((await post('/api/score/traditional', profile)).status).toBe(200);

    const dump = (await (await fetch(base + '/api/breach-dump')).json()) as any;
    expect(dump.shadowDb).toHaveLength(1);
    expect(dump.rawDb).toHaveLength(1);

    const shadowText = JSON.stringify(dump.shadowDb.map((s: any) => s.payload.features));
    expect(scanForPII(shadowText)).toHaveLength(0);
    for (const secret of [profile.fullName, profile.pan, profile.aadhaar, profile.email, profile.phone]) {
      expect(JSON.stringify(dump.shadowDb)).not.toContain(secret);
    }

    const rawText = JSON.stringify(dump.rawDb);
    expect(rawText).toContain(profile.pan);
    expect(scanForPII(rawText).length).toBeGreaterThan(3);
  });
});

describe('demo mode off', () => {
  it('hides the baseline and breach endpoints', async () => {
    expect((await post('/api/score/traditional', profile, offBase)).status).toBe(404);
    expect((await fetch(offBase + '/api/breach-dump')).status).toBe(404);
    const { payload } = await buildShadow(profile);
    expect((await post('/api/score/shadow', payload, offBase)).status).toBe(200);
  });
});

describe('headers', () => {
  it('sets security headers and no-store on the API', async () => {
    const r = await fetch(base + '/api/health');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
});
