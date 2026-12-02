# Pitch deck outline

Eight slides. The right-hand column shows which judging criterion each slide earns.

| # | Slide | Content | Criterion (weight) |
|---|---|---|---|
| 1 | Title | DataShadow Web: loan eligibility without handing over who you are. SNH-WD-03. | Presentation (10%) |
| 2 | The problem | A loan form collects name, Aadhaar, PAN, contact, address, exact income. The scoring decision needs a few coarse factors. One breach exposes everything. | Problem and impact (20%) |
| 3 | The idea | Split every flow: raw data and anything touching it stays on the device; the server receives only a derived shadow. Side-by-side: what you typed vs what is sent. | Innovation (20%) |
| 4 | How it works | The data-flow diagram from `docs/ARCHITECTURE.md`: classify, verify, derive, firewall, then remote or local. Table of withhold, derive, generalize, pass. | Technical (25%) |
| 5 | Live demo | The three-minute script in `docs/DEMO_SCRIPT.md`, or the recording. | Demo (10%), UX (15%) |
| 6 | Evidence | 53 tests; leak audit on 3,000 applicants with 0 leaks and negative controls; utility 89.96% identical decisions with no approve/decline flips. | Technical (25%) |
| 7 | Honest limits and what is next | Minimizes, does not anonymize; trusts client derivation. Next: zero-knowledge or attested derivation, local ML detection, measured k-anonymity, differential privacy. | Feasibility (10%) |
| 8 | Where it applies | Any form-then-score flow: insurance quotes, health intake, job screening, KYC. Swap the field catalog, bands and scorecard; firewall, planner and UI are generic. | Problem and impact (20%), Scalability (10%) |

## Notes

- Put the network inspector screenshot, not an architecture diagram, on slide 3. The payload is the proof.
- Use the breach contrast (7 identifiers vs 0) as the closing visual on slide 5 or 6.
- State the limitations yourself on slide 7. Judges who find them first will count them against you; judges who hear them from you will count them as rigour.
