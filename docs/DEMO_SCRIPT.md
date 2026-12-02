# Demo script (3 minutes)

Works live, as a screen recording, or as a click-through for a judge. Everything below is on one page; nothing needs typing.

**Before you start:** `npm run build && npm start`, open the app, click once on **Check eligibility** to warm it up, then reload. Keep the network switch on **Online**. Record a backup video of the whole run first, in case the venue network or laptop misbehaves.

| Time | Do | Say |
|---|---|---|
| 0:00 | Show the page. | "Every loan form you have ever filled in sends your name, Aadhaar, PAN and exact income to a server. The server needs almost none of that to decide. DataShadow sends it only what it needs." |
| 0:20 | Point at the ledger on the right. | "This is a live ledger. Left column, what I typed. Right column, what the server would receive. Five of sixteen fields never leave this device. Nine leave only as a band or a yes/no check." |
| 0:45 | Click **Karthik Das**, then **Meera Nair**. | "The ledger updates for any applicant. Notice the notes field: free text with a phone number and a PAN pasted in. It is scanned here, flagged, and withheld." |
| 1:05 | Click **Check eligibility**. Scroll to the network inspector. | "This is the complete request that crossed the network. Income as a band, age as a band, postal circle, two yes/no ID checks. No name, no ID, no exact amount. Before it was sent, a firewall in the browser compared it with everything I typed and found nothing." |
| 1:35 | Point at the decision and receipt line. | "The server scored it and returned a decision. Its receipt hash matches the shadow the browser sent, so the browser knows the server scored what it was given." |
| 1:50 | Switch to **Restricted**, click **Check eligibility**. | "Now the network policy blocks remote computation. The same scorecard runs on the device. Same decision, and the request log is empty." |
| 2:10 | Click **Rohan Verma**, switch back to **Online**, click **Check eligibility**. | "His Aadhaar has one digit wrong. The checksum caught it on his device and only the word invalid left. His score is high, but he is routed to manual review." |
| 2:30 | Scroll to **If the database leaks**, click **Simulate a breach**. | "Now the attack. Same application stored two ways. Traditional database: name, Aadhaar, PAN, income, all there. Seven identifiers found by the scanner. DataShadow database: bands and checks. Zero." |
| 2:50 | Show the footer. | "It minimizes data, it does not anonymize it. We say so in the footer, and the repo documents the threat model, including what we do not defend against." |

## If asked

- **"What stops a user lying about their bands?"** Nothing today. The commitment hash enables later audit; zero-knowledge proofs would prove correct derivation. It is the first item in our future work.
- **"Is the scorecard a real credit model?"** No. It is illustrative. The architecture is the contribution and the scorecard is replaceable.
- **"How much accuracy do you lose?"** On 20,000 synthetic applicants, 89.96% identical decisions, never an approve/decline flip, mean score difference 3.5 points. `npm run eval:utility`.
- **"Why not just encrypt it?"** Encryption protects data in transit and at rest. The server still has to decrypt to compute, so a breach or an insider still exposes everything. Here there is nothing to decrypt.
- **"Does it use ML?"** Detection today is regex plus checksum validators, deliberately deterministic and offline. The detector interface accepts a local model.

## Failure plan

- App will not load: play the backup recording.
- Server unreachable: the app falls back to on-device scoring and says so. Present it as the restricted-mode story.
- Breach button errors: confirm `DEMO_MODE` is not `0`.
