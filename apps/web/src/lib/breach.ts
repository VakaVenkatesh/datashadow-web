import type { RawProfile, ShadowPayload } from '@datashadow/core';
import { fetchBreachDump, resetServer, sendBaseline, type BreachDump, type Deps } from './engine';

/**
 * Breach simulation: store the same application in both ways, then read both
 * databases the way an attacker with database access would.
 *   - DataShadow path: only the shadow payload is posted.
 *   - Traditional path: the raw profile is posted to the baseline endpoint.
 */
export async function runBreachDemo(raw: RawProfile, payload: ShadowPayload, deps?: Deps): Promise<BreachDump> {
  await resetServer(deps);
  const f = deps?.fetch ?? globalThis.fetch.bind(globalThis);
  const res = await f('/api/score/shadow', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Shadow endpoint returned ${res.status}`);
  await sendBaseline(raw, deps);
  return fetchBreachDump(deps);
}
