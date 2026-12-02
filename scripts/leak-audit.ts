/**
 * Leak audit: generate many synthetic applicants (about half with PII pasted
 * into the free-text notes), build their shadows, and verify with TWO
 * independent mechanisms that nothing raw is in the outgoing payload:
 *   1. the payload firewall (compares against the raw values), and
 *   2. the PII scanner run directly over the serialized payload.
 * A negative control proves the audit can actually fail.
 *
 * Usage: npm run audit:leaks [-- 5000]
 */
import {
  auditPayload,
  buildShadow,
  mulberry32,
  randomHex,
  scanForPII,
  scoreFeatures,
  shadowHash,
  syntheticProfile,
} from '../packages/core/src/index';
import { DEMO_TENANT_ID, createSqliteStore } from '../apps/server/src/db';

async function main() {
  const N = Number(process.argv[2] ?? 3000);
  const today = new Date();
  const rng = mulberry32(20261201);
  const store = createSqliteStore(':memory:');
  store.ensureDemoTenant(null);

  let firewallFailures = 0;
  let scannerFailures = 0;
  let dbScannerFailures = 0;
  let piiInNotes = 0;
  let rawFieldsTyped = 0;

  for (let i = 0; i < N; i++) {
    const p = syntheticProfile(rng, today);
    const { payload, normalized } = await buildShadow(p, today);
    rawFieldsTyped += Object.keys(p).length;
    if (scanForPII(p.notes).length > 0) piiInNotes++;
    if (!auditPayload(payload, normalized).ok) firewallFailures++;
    if (scanForPII(JSON.stringify(payload.features)).length > 0) scannerFailures++;

    const scored = scoreFeatures(payload.features);
    store.insertDecision({
      id: randomHex(8),
      tenantId: DEMO_TENANT_ID,
      source: 'api',
      createdAt: today.toISOString(),
      decision: scored.decision,
      score: scored.score,
      shadowHash: await shadowHash(payload),
      features: payload.features,
    });
  }

  for (const rowJson of store.listAllFeatureJson()) {
    if (scanForPII(rowJson).length > 0) dbScannerFailures++;
  }
  store.close();

  // Negative controls: the audit must be capable of failing.
  const probe = syntheticProfile(mulberry32(1), today);
  const { payload: good, normalized } = await buildShadow(probe, today);
  const leakyPin = { ...good, features: { ...good.features, regionCode: normalized.pincode } };
  const leakyEmail = { ...good, features: { ...good.features, regionCode: normalized.email } };
  const controlsCaught = !auditPayload(leakyPin, normalized).ok && !auditPayload(leakyEmail, normalized).ok;

  console.log('DataShadow leak audit');
  console.log('---------------------');
  console.log(`applicants audited:            ${N}`);
  console.log(`raw fields typed (total):      ${rawFieldsTyped}`);
  console.log(`profiles with PII in notes:    ${piiInNotes}`);
  console.log(`firewall failures:             ${firewallFailures}`);
  console.log(`PII-scanner failures:          ${scannerFailures}`);
  console.log(`DB PII-scanner failures:       ${dbScannerFailures}`);
  console.log(`negative controls caught:      ${controlsCaught ? 'yes' : 'NO'}`);

  if (firewallFailures || scannerFailures || dbScannerFailures || !controlsCaught) {
    console.error('\nLEAK AUDIT FAILED');
    process.exit(1);
  }
  console.log('\nLEAK AUDIT PASSED');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
