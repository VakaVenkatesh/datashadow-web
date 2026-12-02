# Architecture and threat model

## Principle

A server should receive the least information that still lets it do its job. For a loan-eligibility check, the job is "score a handful of coarse risk factors", which needs none of the applicant's identity and none of their exact figures.

## Data flow

```mermaid
flowchart LR
  subgraph Browser["Browser (trusted by the user)"]
    F[Form: 16 raw fields] --> C[Classify fields<br/>+ scan free text for PII]
    C --> V[Verify Aadhaar / PAN locally]
    V --> D[Derive bands and ratios]
    D --> W{Payload firewall}
    W -- pass and online --> S[Send shadow]
    W -- fail, restricted or offline --> L[Score on device]
  end
  S --> API[Server: strict schema<br/>scorecard-v1]
  API --> R[Decision + reasons + receipt hash]
  R --> H[Browser verifies receipt hash]
  L --> OUT[Decision shown]
  H --> OUT
```

Steps 1 to 4 always run on the device because they need raw values. Only step 5, the scorecard, may run remotely, and `planExecution` in `packages/core/src/policy.ts` decides where, from the network mode and the firewall result.

## Field handling

| Handling | Meaning | Fields |
|---|---|---|
| Withhold | Never leaves the device in any form | name, email, mobile, address, free-text notes |
| Derive | Only a locally computed fact leaves | Aadhaar and PAN (valid or invalid), existing EMIs, loan amount, tenure (folded into ratio bands) |
| Generalize | Only a coarse band leaves | date of birth (age band), PIN code (2-digit postal circle), years employed, monthly income |
| Pass | Sent as chosen | employment type, loan purpose |

The classification catalog is in `packages/core/src/classify.ts`. Free text that actually contains an identifier is reclassified as a direct identifier and is still withheld.

## The shadow

```json
{
  "v": 1,
  "sessionId": "<random 128-bit>",
  "commitment": "<sha256(salt | canonical raw profile)>",
  "features": {
    "incomeBand": "50to100k", "postLoanFoirBand": "20to35", "ltiBand": "lt0_5",
    "ageBand": "25to34", "regionCode": "52", "employmentType": "salaried",
    "employedBand": "gte7", "loanPurpose": "vehicle",
    "idChecks": { "aadhaarValid": true, "panValid": true }
  }
}
```

- `sessionId` is random and unrelated to the user.
- `commitment` is a salted hash. The salt never leaves the device, so the server cannot test guesses against it. It lets the user later show that a shadow corresponds to a specific raw profile.
- Post-loan obligations ratio is computed on the device as (existing EMIs plus an estimated EMI at an assumed 11% rate) divided by monthly income.

## Defences, in order

1. **Local classification and derivation.** Raw values are consumed on the device and produce only enums and booleans.
2. **Payload firewall (browser).** Before any request: allow-listed schema only; no raw identifier substring; no word from the name, address or notes; no exact money amount; an independent PII scan finds nothing. Any failure blocks the send and forces local scoring.
3. **Strict server schema.** Zod `.strict()` objects with enum values and fixed-format tokens. Unknown keys are rejected. Errors report paths and codes, never values.
4. **No request logging, no caching.** The server logs no request data. API responses are `Cache-Control: no-store`. Body size is capped at 16 KB.
5. **Receipt verification.** The server returns SHA-256 of the canonical shadow it scored. The browser compares it with the shadow it sent, which detects tampering or substitution in transit or by an intermediary.

## Threat model

| Threat | Outcome |
|---|---|
| Server database is breached | Attacker obtains bands and yes/no flags per session. No name, ID, contact detail or exact amount. Demonstrated by the breach simulator. |
| Curious or malicious server operator | Same as above. The server never held the raw values. |
| Network observer | Sees the same shadow, which is already minimal. Use TLS in deployment to prevent modification. |
| Developer accidentally adds a raw field to the payload | The firewall and the strict server schema both reject it, and the leak audit and tests fail. |
| Free text contains PII | Scanned locally and withheld entirely. |
| Server unreachable | Automatic fallback to the identical on-device scorecard. |
| Malicious client lies about its derived features | **Not prevented.** The server cannot check that bands match the user's real data. The commitment enables after-the-fact audit only. Closing this needs zero-knowledge proofs or signed attestations. |
| Re-identification from bands combined with outside data | **Reduced, not eliminated.** Income band, age band, postal circle, employment type and tenure band together may be rare in a small population. We have not measured k-anonymity on real data. |
| Compromised browser or malicious extension | **Out of scope.** The device is the trust boundary. |
| Timing or payload-size side channels | **Not addressed.** |

## Why bands, and what they cost

Bands are the only granularity at which a number may leave the device. They bound what the server can learn, and they make the firewall's job simple: any number that is not a band is a violation. The cost is decision quality near band edges. `npm run eval:utility` measures it against an exact-value model: 89.95% identical decisions, no approve/decline flips, mean score difference 3.52 points on a 0 to 100 scale.

`packages/core/src/anonymity.ts` also measures each shadow against a 3,000-applicant synthetic cohort on the device; when fewer than 5 synthetic applicants share the quasi-identifier tuple, `regionCode` is automatically suppressed to `"00"` (without affecting the score).

## Verification

| Layer | What is checked | Where |
|---|---|---|
| Validators | Verhoeff test vector, Aadhaar, PAN, Luhn, phone, age | `validators.test.ts` |
| Detection | PII found in free text; checksum-failing numbers ignored | `detect.test.ts` |
| Shadow and firewall | No raw value in any payload; smuggled fields blocked | `shadow.test.ts` |
| Server | Schema strictness, no echo of values, demo-mode gating, headers | `app.test.ts` |
| Cross-layer | Real browser logic against the real server: wire contents, restricted mode sends nothing, identical results on device and server, fallback, breach contrast | `e2e.test.ts` |
| Leak audit | 3,000 synthetic applicants, two independent mechanisms, negative controls | `scripts/leak-audit.ts` |
| Utility | Shadow vs exact model on 20,000 applicants | `scripts/eval-utility.ts` |

## Extending

- **Local ML detection:** implement the `Detector` interface in `detect.ts` with a transformers.js NER model and pass it to `classifyProfile`. Results merge with the regex detector.
- **New domain:** replace `FIELD_CATALOG`, the band definitions and `scoreFeatures`; the firewall, planner and UI are generic.
- **Stronger guarantees:** add differential-privacy noise to bands, or attested derivation.
