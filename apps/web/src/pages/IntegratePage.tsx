import { useState, type Ref } from 'react';
import { buildShadow } from '@datashadow/core';
import { PERSONAS } from '../lib/personas';
import { fetchHealth, scoreWithApiV1 } from '../lib/saasApi';

const REQUEST_SHAPE = `{
  "v": 1,
  "sessionId": "<32-char random hex>",
  "commitment": "<64-char SHA-256 hex of salt | raw profile>",
  "features": {
    "incomeBand": "50to100k",
    "postLoanFoirBand": "20to35",
    "ltiBand": "lt0_5",
    "ageBand": "25to34",
    "regionCode": "52",
    "employmentType": "salaried",
    "employedBand": "gte7",
    "loanPurpose": "vehicle",
    "idChecks": { "aadhaarValid": true, "panValid": true }
  }
}`;

const RESPONSE_SHAPE = `{
  "decision": "APPROVED",
  "score": 85,
  "reasons": ["Post-loan obligations 20-35% of income (+12)", "..."],
  "flags": [],
  "contributions": [{ "factor": "income", "label": "Income ₹50k–1L", "points": 14 }],
  "receipt": {
    "decisionId": "<16-char hex>",
    "shadowHash": "<64-char SHA-256 of canonical shadow>",
    "evaluatedOn": "server",
    "scorer": "scorecard-v1"
  }
}`;

const CURL_SNIPPET = `curl -X POST http://localhost:8787/api/v1/score \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer dsk_your_tenant_api_key_here" \\
  -d '${REQUEST_SHAPE.replace(/\s+/g, ' ')}'`;

const TS_SNIPPET = `import { auditPayload, buildShadow, shadowHash } from '@datashadow/core';

const { payload, normalized } = await buildShadow(rawProfile);
const audit = auditPayload(payload, normalized);
if (!audit.ok) throw new Error('Blocked by browser payload firewall');

const res = await fetch('/api/v1/score', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: 'Bearer dsk_your_tenant_api_key_here',
  },
  body: JSON.stringify(payload),
});
const data = await res.json();
const verified = data.receipt?.shadowHash === (await shadowHash(payload));`;

export function IntegratePage({
  active,
  headingRef,
  onDecisionRecorded,
}: {
  active: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  onDecisionRecorded?: () => void;
}) {
  const [tryBusy, setTryBusy] = useState(false);
  const [tryReq, setTryReq] = useState('');
  const [tryRes, setTryRes] = useState('');
  const [tryErr, setTryErr] = useState('');

  async function handleTryIt() {
    setTryBusy(true);
    setTryErr('');
    try {
      const health = await fetchHealth();
      const { payload } = await buildShadow(PERSONAS[0]!.profile);
      setTryReq(JSON.stringify(payload, null, 2));
      const res = await scoreWithApiV1(health.demoMode, payload);
      setTryRes(JSON.stringify(res, null, 2));
      onDecisionRecorded?.();
    } catch (e) {
      setTryErr(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setTryBusy(false);
    }
  }

  return (
    <div hidden={!active}>
      <main className="saas-main">
        <section className="intro">
          <h1 ref={headingRef} tabIndex={-1}>
            Integrate DataShadow
          </h1>
          <p>
            Run classification, ID verification, band generalization, and the payload firewall in the user&rsquo;s browser, then send only the derived shadow to <code>POST /api/v1/score</code> with your tenant Bearer key.
          </p>
        </section>

        <section className="panel" aria-labelledby="flow-title">
          <h2 id="flow-title">How integration works</h2>
          <ol className="flow-list">
            <li><strong>Derive locally:</strong> Call <code>buildShadow(rawProfile)</code> in the browser to convert raw inputs into bands and boolean ID flags.</li>
            <li><strong>Audit before send:</strong> Run <code>auditPayload(payload, normalized)</code>. If any raw field appears, block the network call and score locally instead.</li>
            <li><strong>Score remotely:</strong> Send the shadow to <code>POST /api/v1/score</code> with <code>Authorization: Bearer dsk_...</code>. The server applies your tenant&rsquo;s thresholds and persists only bands.</li>
            <li><strong>Verify &amp; reconstruct:</strong> Compare <code>receipt.shadowHash</code> with <code>shadowHash(payload)</code> and hydrate the exact explanation locally.</li>
          </ol>
        </section>

        <div className="saas-two-col">
          <section className="panel" aria-labelledby="req-shape-title">
            <h2 id="req-shape-title">Request body (<code>POST /api/v1/score</code>)</h2>
            <pre className="json">{REQUEST_SHAPE}</pre>
          </section>

          <section className="panel" aria-labelledby="res-shape-title">
            <h2 id="res-shape-title">Response body</h2>
            <pre className="json">{RESPONSE_SHAPE}</pre>
          </section>
        </div>

        <div className="saas-two-col">
          <section className="panel" aria-labelledby="curl-title">
            <h2 id="curl-title">curl example</h2>
            <pre className="json">{CURL_SNIPPET}</pre>
          </section>

          <section className="panel" aria-labelledby="ts-title">
            <h2 id="ts-title">TypeScript client snippet</h2>
            <pre className="json">{TS_SNIPPET}</pre>
          </section>
        </div>

        <section className="panel" aria-labelledby="try-title">
          <h2 id="try-title">Try it</h2>
          <p className="section-lede">
            Builds a fresh shadow from the example applicant (<code>Meera Nair</code>) in your browser and sends it to <code>/api/v1/score</code> using the active key (automatic demo key in demo mode, or your Settings key).
          </p>
          <div style={{ marginTop: '12px' }}>
            <button type="button" className="primary" onClick={() => void handleTryIt()} disabled={tryBusy}>
              {tryBusy ? 'Sending…' : 'Send example shadow to /api/v1/score'}
            </button>
          </div>
          {tryErr && <p className="error" role="alert" style={{ marginTop: '10px' }}>{tryErr}</p>}
          {tryRes && (
            <div className="saas-two-col" style={{ marginTop: '14px' }}>
              <div>
                <h3>Sent shadow payload</h3>
                <pre className="json">{tryReq}</pre>
              </div>
              <div>
                <h3>Server response</h3>
                <pre className="json">{tryRes}</pre>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
