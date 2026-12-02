/**
 * Cross-layer tests: the real browser-side logic (apps/web/src/lib) talking to
 * the real Express app over HTTP. No mocks of either side.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanForPII } from '@datashadow/core';
import { runBreachDemo } from '../../web/src/lib/breach';
import { runApplication, type Deps } from '../../web/src/lib/engine';
import { PERSONAS } from '../../web/src/lib/personas';
import { createApp } from './app';

let server: Server;
let calls: string[] = [];
let deps: Deps;
const meera = PERSONAS[0]!.profile;

beforeAll(() => {
  server = createApp({ demoMode: true }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  deps = {
    now: () => new Date(),
    fetch: ((url: string, init?: RequestInit) => {
      calls.push(String(url));
      return fetch(base + url, init);
    }) as typeof fetch,
  };
});
afterAll(() => server.close());

describe('online', () => {
  it('scores on the server from the shadow alone, verifies the receipt, and reconstructs locally', async () => {
    calls = [];
    const o = await runApplication(meera, 'online', deps);
    expect(o.executedOn).toBe('server');
    expect(o.receiptVerified).toBe(true);
    expect(o.audit.ok).toBe(true);
    expect(o.reconstructed.applicantName).toBe(meera.fullName);
    expect(o.reconstructed.summary).toContain('Meera Nair');
    expect(o.anonymity.cohortSize).toBe(3000);
    expect(calls).toEqual(['/api/score/shadow']);
  });

  it('puts nothing identifying on the wire', async () => {
    const o = await runApplication(meera, 'online', deps);
    const wire = o.wireBody!;
    for (const s of [meera.fullName, meera.email, meera.phone, meera.aadhaar, meera.pan, meera.dob, meera.address, '522002', '95000', '500000']) {
      expect(wire).not.toContain(s);
    }
    expect(scanForPII(JSON.stringify(JSON.parse(wire).features))).toHaveLength(0);
  });
});

describe('network modes', () => {
  it.each(['restricted', 'offline'] as const)('%s: no request leaves the browser', async (mode) => {
    calls = [];
    const o = await runApplication(meera, mode, deps);
    expect(calls).toHaveLength(0);
    expect(o.wireBody).toBeNull();
    expect(o.executedOn).toBe('device');
    expect(o.plan.find((s) => s.id === 'score')!.where).toBe('LOCAL');
  });

  it('gives the same decision and score on-device as on the server', async () => {
    for (const p of PERSONAS) {
      const remote = await runApplication(p.profile, 'online', deps);
      const local = await runApplication(p.profile, 'offline', deps);
      expect(local.result.decision).toBe(remote.result.decision);
      expect(local.result.score).toBe(remote.result.score);
    }
  });

  it('falls back to the device, with an explanation, when the server is unreachable', async () => {
    const down: Deps = { now: () => new Date(), fetch: (() => Promise.reject(new Error('connection refused'))) as typeof fetch };
    const o = await runApplication(meera, 'online', down);
    expect(o.executedOn).toBe('device');
    expect(o.fellBack).toMatch(/Server unreachable/);
    expect(o.wireBody).toBeNull();
    expect(o.result.decision).toBe('APPROVED');
  });
});

describe('invalid input', () => {
  it('is rejected before anything is computed or sent', async () => {
    calls = [];
    await expect(runApplication({ ...meera, dob: 'nope', monthlyIncome: 0 }, 'online', deps)).rejects.toThrow(/Invalid profile/);
    expect(calls).toHaveLength(0);
  });
});

describe('breach demo', () => {
  it('leaves the traditional store full of identity and the shadow store empty of it', async () => {
    const o = await runApplication(meera, 'online', deps);
    const dump = await runBreachDemo(meera, o.payload, deps);
    const rawText = JSON.stringify(dump.rawDb);
    const shadowText = JSON.stringify(dump.shadowDb);
    expect(rawText).toContain(meera.pan);
    expect(rawText).toContain(meera.email);
    expect(scanForPII(rawText).length).toBeGreaterThanOrEqual(5);
    expect(shadowText).not.toContain(meera.pan);
    expect(shadowText).not.toContain(meera.email);
    expect(scanForPII(JSON.stringify(dump.shadowDb.map((s) => s.payload.features)))).toHaveLength(0);
  });
});
