# DataShadow Web

**SNH 26, Track 2 (Web Development), challenge SNH-WD-03: DataShadow Web, a zero-trust personal data architecture.**

A loan-eligibility app in which raw personal data never reaches the server. The browser classifies every field, verifies IDs locally, converts exact values into coarse bands, audits the outgoing request, and sends only a small derived representation, the *shadow*. The server scores the shadow and returns a decision. If the network is restricted or offline, the identical scorecard runs on the device instead.

## Try it

```bash
npm install
npm run build        # builds the web app
npm start            # http://localhost:8787  (API + built web app)
```

For development with hot reload: `npm run dev` (web on :5173, API on :8787).

Requires Node 22 or newer. Copy `.env.example` to `.env` to change the port, database path, admin token, or switch demo mode off. Note: in demo mode, the `"Demo Lender"` API key rotates on every server startup (kept in memory for `/api/demo/key` and stored hashed in SQLite), which assumes a single server process. Decision history persists across restarts.

In the app: pick an example applicant, watch the **ledger** on the right update as you type, press **Check eligibility**, inspect the **network inspector** below, and press **Simulate a breach**. Use **Dashboard**, **Integrate**, and **Settings** in the top bar for multi-tenant stats, API snippets, and thresholds.

## What the brief asks for, and where it lives

| SNH-WD-03 requirement | What we built | Code |
|---|---|---|
| Identifying sensitive fields | Field catalog with sensitivity classes; free text (notes, address) scanned with regex, checksum validators (Verhoeff for Aadhaar, Luhn, PAN format), and profile-context matching | `packages/core/src/classify.ts`, `detect.ts`, `validators.ts` |
| Classifying computation | Every pipeline step is labelled device or server, with a stated reason | `packages/core/src/policy.ts` |
| Deciding local vs remote execution | Automatic planner: raw-data steps are pinned to the device; the scorecard runs remotely only if the network allows it and the firewall passed | `policy.ts`, `apps/web/src/lib/engine.ts` |
| Transforming data before transmission | Withhold, derive, or generalize per field; exact income, EMIs and loan terms become ratio bands; small anonymity sets auto-suppress postal circle | `packages/core/src/shadow.ts`, `anonymity.ts`, `bands.ts` |
| Maintaining functionality under restricted connectivity | Restricted, offline, and real `navigator.onLine` modes run the same scorecard on-device; Service Worker caches the app shell; server failure falls back automatically | `engine.ts`, `scorecard.ts`, `apps/web/public/sw.js` |
| Reconstructing server results without exposing raw data | The server returns a generic decision, band reasons and receipt hash; the browser verifies the receipt and reconstructs a personalized exact-value breakdown locally | `apps/server/src/app.ts`, `apps/web/src/lib/reconstruct.ts`, `engine.ts` |
| Functional results without unnecessary raw-data transmission | Utility evaluation against an exact-value model (below) | `scripts/eval-utility.ts` |

## Safeguards worth knowing about

- **Payload firewall.** Immediately before any request, the browser checks the outgoing body against the raw values the user typed. It enforces an allow-listed schema, rejects any identifier, name, free-text word or exact amount, and runs an independent PII scan. If it fails, the send is blocked and the scorecard runs locally (fail closed).
- **Strict server schema.** The server accepts only enum bands, booleans and fixed-format tokens, and rejects unknown keys. There is no field in which raw personal data could be expressed. Validation errors never echo submitted values.
- **One scorecard, two places.** The same code scores on the server and on the device, so the decision is identical. This is tested for every example applicant.
- **Receipt verification.** The server returns a SHA-256 of the shadow it scored. The browser compares it to what it sent.

## Measured results

All numbers are reproducible with the commands shown. They use a synthetic population and a rule-based reference model, so they measure the cost of generalization, not real-world credit risk.

| Check | Command | Result |
|---|---|---|
| Tests (unit, server, cross-layer) | `npm test` | 67 passing |
| Leak audit: 3,000 synthetic applicants, about half with PII pasted into notes | `npm run audit:leaks` | 0 firewall failures, 0 PII-scanner hits, negative controls caught |
| Utility: shadow scorecard vs exact-value reference, 20,000 applicants | `npm run eval:utility` | 89.95% same decision, 0.00% approve/decline flips, mean score difference 3.52 points |

Every disagreement is one step apart. The two models never disagree between APPROVED and DECLINED. The differences are borderline cases: sometimes the shadow refers a case the exact model would have decided, and sometimes it decides a case the exact model would have referred. Class recall against the exact model is 96.8% for approvals, 92.3% for declines and 74.6% for referrals (`npm run eval:utility` prints the full confusion matrix).

Run everything at once with `npm run verify`.

## AI assistance and third-party software

**AI-assisted development.** The initial scaffold of this project was written with Claude (Anthropic) as preparation. I understand and can explain the implementation.

**Third-party software:** React, Vite, Express, Zod, better-sqlite3, TypeScript, Vitest, and Fontsource packages for the Bricolage Grotesque and Instrument Sans fonts (open licence).

**Data:** no external datasets. Every applicant, name and ID number is synthetic. The Aadhaar checksum is the published Verhoeff algorithm.

## Limitations, stated plainly

- **This minimizes data; it does not fully anonymize it.** In the Working demo, the browser checks the shadow's anonymity-set size against a 3,000-applicant synthetic cohort and suppresses `regionCode` to `"00"` when fewer than 5 synthetic applicants match (with zero score change; callers invoking `buildShadow` directly must pass `{ autoCoarsen: true }`). Still, bands combined with external datasets can narrow a person down, and we have not measured k-anonymity on a real population.
- **The server trusts the client's derivation.** A malicious client could send bands that do not match its real data. The `commitment` field (a salted hash of the raw profile; the salt never leaves the device) allows later audit, but we do not yet prove correct derivation. Zero-knowledge proofs or signed attestations would close this gap.
- **Detection is regex plus checksums, not machine learning.** It is deterministic and fully offline, and the `Detector` interface in `detect.ts` is where a local NER model (for example transformers.js) would plug in.
- **The scorecard is illustrative.** It is not a credit model. All applicants, names and ID numbers are fictional.
- **Breach simulator is in memory.** Tenants and decision history persist in SQLite (`./data/datashadow.db`), while the breach simulator's comparison arrays (`shadowDb`/`rawDb`) reset when the server restarts.
- **Dependencies.** `npm audit --omit=dev` reports 0 vulnerabilities. `npm audit` still lists advisories in dev tooling (vitest, the Vite dev server, esbuild); they affect a developer's machine while testing, not the deployed app, and fixing them needs major-version upgrades.
- **Running in production.** `npm start` runs the TypeScript server directly with `tsx`, so install dev dependencies on the host (`npm ci`) and build the web app first.
- **Demo mode** exposes `/api/score/traditional`, `/api/breach-dump`, `/api/reset`, and `/api/demo/*` (including `/api/demo/key` and sample traffic). Set `DEMO_MODE=0` and all of them return 404. Use `/api/v1/*` with Bearer keys for authenticated, rate-limited tenant traffic (`/api/score/shadow` is open for the interactive demo).

## Repository layout

```
packages/core     privacy engine: validators, detection, classification, policy,
                  shadow builder, scorecard, firewall (no framework dependencies)
apps/server       Express API + SQLite store: /api/v1/* tenant endpoints, /api/admin/*,
                  demo shadow/baseline/breach endpoints
apps/web          React UI: Working demo, Lender Dashboard, Integrate guide, Settings
scripts           leak audit and utility evaluation
docs              architecture and threat model, demo script, pitch outline, plan
```

More detail: [architecture and threat model](docs/ARCHITECTURE.md), [demo script](docs/DEMO_SCRIPT.md), [pitch outline](docs/PITCH_OUTLINE.md), [project plan](docs/PLAN.md).
