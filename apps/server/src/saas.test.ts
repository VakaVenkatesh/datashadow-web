import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildShadow,
  makeSyntheticAadhaar,
  scanForPII,
  scoreFeatures,
  type RawProfile,
} from '@datashadow/core';
import { createApp } from './app';
import { createSqliteStore, type ShadowStore } from './db';

const sampleProfile: RawProfile = {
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
  notes: 'Call 9123456780',
};

const borderlineProfile: RawProfile = {
  ...sampleProfile,
  fullName: 'Priya Rao',
  employmentType: 'business',
  yearsEmployed: 4,
  monthlyIncome: 60_000,
  monthlyObligations: 12_000,
  loanAmount: 1_000_000,
  loanPurpose: 'business',
  notes: '',
};

async function reqJson(base: string, url: string, init?: RequestInit) {
  const res = await fetch(base + url, init);
  const text = await res.text();
  return { status: res.status, json: text ? (JSON.parse(text) as any) : null, text };
}

describe('SaaS tenant API, auth, persistence and rate limits', () => {
  const ADMIN_TOKEN = 'test-admin-secret-token';
  let server: Server;
  let base = '';
  let noAdminServer: Server;
  let noAdminBase = '';
  let offServer: Server;
  let offBase = '';
  let demoKey = '';

  beforeAll(async () => {
    const app = createApp({ demoMode: true, databasePath: ':memory:', adminToken: ADMIN_TOKEN });
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    noAdminServer = createApp({ demoMode: true, databasePath: ':memory:', adminToken: '' }).listen(0);
    noAdminBase = `http://127.0.0.1:${(noAdminServer.address() as AddressInfo).port}`;

    offServer = createApp({ demoMode: false, databasePath: ':memory:', adminToken: ADMIN_TOKEN }).listen(0);
    offBase = `http://127.0.0.1:${(offServer.address() as AddressInfo).port}`;

    const dk = await reqJson(base, '/api/demo/key');
    demoKey = dk.json.apiKey;
  });

  afterAll(() => {
    server.close();
    noAdminServer.close();
    offServer.close();
  });

  it('rejects missing or invalid Bearer keys with 401', async () => {
    for (const ep of ['/api/v1/stats', '/api/v1/audit']) {
      expect((await reqJson(base, ep)).status).toBe(401);
      expect((await reqJson(base, ep, { headers: { authorization: 'Bearer dsk_invalid' } })).status).toBe(401);
    }
    const { payload } = await buildShadow(sampleProfile);
    const r = await reqJson(base, '/api/v1/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer wrong' },
      body: JSON.stringify(payload),
    });
    expect(r.status).toBe(401);
  });

  it('gates admin endpoints: 404 when ADMIN_TOKEN is unset, 401 on wrong token', async () => {
    const unset = await reqJson(noAdminBase, '/api/admin/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ name: 'Acme' }),
    });
    expect(unset.status).toBe(404);

    const wrong = await reqJson(base, '/api/admin/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': 'nope' },
      body: JSON.stringify({ name: 'Acme' }),
    });
    expect(wrong.status).toBe(401);

    const missing = await reqJson(base, '/api/admin/tenants/demo-lender/config', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ approve: 70, refer: 45 }),
    });
    expect(missing.status).toBe(401);
  });

  it('creates tenants, applies tenant thresholds, and aggregates stats and audit cleanly', async () => {
    const created = await reqJson(base, '/api/admin/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ name: 'Bank Alpha', config: { approve: 80, refer: 50 } }),
    });
    expect(created.status).toBe(201);
    expect(created.json.apiKey).toMatch(/^dsk_[0-9a-f]{64}$/);
    const tenantId = created.json.id as string;
    const tenantKey = created.json.apiKey as string;

    const { payload: pBorderline } = await buildShadow(borderlineProfile);
    const defaultResult = scoreFeatures(pBorderline.features);
    expect(defaultResult.decision).toBe('REFER');

    // Under Bank Alpha's stricter thresholds (approve 80, refer 50), borderline score (<50 or <80) changes:
    const scoredStrict = await reqJson(base, '/api/v1/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tenantKey}` },
      body: JSON.stringify(pBorderline),
    });
    expect(scoredStrict.status).toBe(200);
    expect(scoredStrict.json.score).toBe(defaultResult.score);
    expect(scoredStrict.json.decision).toBe(scoreFeatures(pBorderline.features, { approve: 80, refer: 50 }).decision);

    // Update Bank Alpha thresholds to lenient so the same shadow becomes APPROVED:
    const patched = await reqJson(base, `/api/admin/tenants/${tenantId}/config`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ approve: defaultResult.score, refer: 20 }),
    });
    expect(patched.status).toBe(200);

    const scoredLenient = await reqJson(base, '/api/v1/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tenantKey}` },
      body: JSON.stringify(pBorderline),
    });
    expect(scoredLenient.status).toBe(200);
    expect(scoredLenient.json.decision).toBe('APPROVED');

    // Stats and audit check
    const stats = await reqJson(base, '/api/v1/stats', {
      headers: { authorization: `Bearer ${tenantKey}` },
    });
    expect(stats.status).toBe(200);
    expect(stats.json.tenant.name).toBe('Bank Alpha');
    expect(stats.json.total).toBe(2);
    expect(stats.json.perDay).toHaveLength(14);
    expect(stats.json.recent).toHaveLength(2);
    expect(stats.json.piiHitsInStored).toBe(0);
    expect(scanForPII(JSON.stringify(stats.json.recent))).toHaveLength(0);

    const audit = await reqJson(base, '/api/v1/audit?limit=1&offset=1', {
      headers: { authorization: `Bearer ${tenantKey}` },
    });
    expect(audit.status).toBe(200);
    expect(audit.json.total).toBe(2);
    expect(audit.json.items).toHaveLength(1);
    expect(audit.json.items[0].shadowHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('records working-page decisions under Demo Lender, supports sample traffic, and hides demo endpoints when off', async () => {
    const { payload } = await buildShadow(sampleProfile);
    const workingRes = await reqJson(base, '/api/score/shadow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    expect(workingRes.status).toBe(200);

    const sampleAdd = await reqJson(base, '/api/demo/sample-traffic', { method: 'POST' });
    expect(sampleAdd.status).toBe(201);
    expect(sampleAdd.json.inserted).toBe(200);

    const sampleStats = await reqJson(base, '/api/v1/stats?source=sample', {
      headers: { authorization: `Bearer ${demoKey}` },
    });
    expect(sampleStats.status).toBe(200);
    expect(sampleStats.json.total).toBe(200);
    expect(sampleStats.json.piiHitsInStored).toBe(0);
    expect(sampleStats.json.recent.every((r: any) => r.source === 'sample')).toBe(true);

    const sampleDel = await reqJson(base, '/api/demo/sample-traffic', { method: 'DELETE' });
    expect(sampleDel.status).toBe(200);
    expect(sampleDel.json.deleted).toBe(200);

    // Working decision remains after sample cleanup:
    const workingStats = await reqJson(base, '/api/v1/stats?source=working', {
      headers: { authorization: `Bearer ${demoKey}` },
    });
    expect(workingStats.status).toBe(200);
    expect(workingStats.json.total).toBeGreaterThanOrEqual(1);

    // Demo endpoints return 404 when DEMO_MODE=0:
    expect((await reqJson(offBase, '/api/demo/key')).status).toBe(404);
    expect((await reqJson(offBase, '/api/demo/sample-traffic', { method: 'POST' })).status).toBe(404);
    expect((await reqJson(offBase, '/api/demo/sample-traffic', { method: 'DELETE' })).status).toBe(404);
  });

  it('rotates demo key on restart and disables demo key when DEMO_MODE=0 on the same DB', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'datashadow-db-'));
    const dbFile = path.join(dir, 'persist.db');
    let a1: ReturnType<typeof createApp> | undefined;
    let a2: ReturnType<typeof createApp> | undefined;
    let a3: ReturnType<typeof createApp> | undefined;
    try {
      a1 = createApp({ demoMode: true, databasePath: dbFile });
      const s1 = a1.listen(0);
      const b1 = `http://127.0.0.1:${(s1.address() as AddressInfo).port}`;
      const k1 = (await reqJson(b1, '/api/demo/key')).json.apiKey as string;
      const { payload } = await buildShadow(sampleProfile);
      await reqJson(b1, '/api/score/shadow', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      s1.close();
      (a1.locals.store as ShadowStore).close();

      // Restart with DEMO_MODE=1: new demo key rotates, decision history persists
      a2 = createApp({ demoMode: true, databasePath: dbFile });
      const s2 = a2.listen(0);
      const b2 = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`;
      const k2 = (await reqJson(b2, '/api/demo/key')).json.apiKey as string;
      expect(k2).not.toBe(k1);
      expect((await reqJson(b2, '/api/v1/stats', { headers: { authorization: `Bearer ${k1}` } })).status).toBe(401);
      const stats2 = await reqJson(b2, '/api/v1/stats', { headers: { authorization: `Bearer ${k2}` } });
      expect(stats2.status).toBe(200);
      expect(stats2.json.total).toBe(1);
      s2.close();
      (a2.locals.store as ShadowStore).close();

      // Restart with DEMO_MODE=0: demo key disabled completely
      a3 = createApp({ demoMode: false, databasePath: dbFile });
      const s3 = a3.listen(0);
      const b3 = `http://127.0.0.1:${(s3.address() as AddressInfo).port}`;
      expect((await reqJson(b3, '/api/v1/stats', { headers: { authorization: `Bearer ${k2}` } })).status).toBe(401);
      s3.close();
      (a3.locals.store as ShadowStore).close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces per-key and per-IP rate limits with 429', async () => {
    const rlApp = createApp({
      demoMode: true,
      databasePath: ':memory:',
      rateLimit: { windowMs: 60_000, maxPerKey: 2, maxPerIp: 4 },
    });
    const rlServer = rlApp.listen(0);
    const rlBase = `http://127.0.0.1:${(rlServer.address() as AddressInfo).port}`;
    try {
      const k = (await reqJson(rlBase, '/api/demo/key')).json.apiKey as string;
      const r1 = await reqJson(rlBase, '/api/v1/stats', { headers: { authorization: `Bearer ${k}` } });
      const r2 = await reqJson(rlBase, '/api/v1/stats', { headers: { authorization: `Bearer ${k}` } });
      const r3 = await reqJson(rlBase, '/api/v1/stats', { headers: { authorization: `Bearer ${k}` } });
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(429);
      expect(r3.json).toEqual({ error: 'rate_limited' });

      // Different/missing key still hits per-IP limit (4 total allowed; 4th passes auth check->401, 5th hits 429):
      const r4 = await reqJson(rlBase, '/api/v1/stats');
      const r5 = await reqJson(rlBase, '/api/v1/stats');
      expect(r4.status).toBe(401);
      expect(r5.status).toBe(429);
    } finally {
      rlServer.close();
    }
  });

  it('keeps existing /api/score/shadow responding normally if persistence throws', async () => {
    const baseStore = createSqliteStore(':memory:');
    const brokenStore: ShadowStore = {
      ...baseStore,
      insertDecision() {
        throw new Error('simulated disk full');
      },
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const brokenServer = createApp({ demoMode: true, store: brokenStore }).listen(0);
    const brokenBase = `http://127.0.0.1:${(brokenServer.address() as AddressInfo).port}`;
    try {
      const { payload } = await buildShadow(sampleProfile);
      const res = await reqJson(brokenBase, '/api/score/shadow', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(200);
      expect(res.json.decision).toBe(scoreFeatures(payload.features).decision);
    } finally {
      brokenServer.close();
      baseStore.close();
      errSpy.mockRestore();
    }
  });
});
