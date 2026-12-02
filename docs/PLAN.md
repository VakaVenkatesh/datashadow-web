# Plan: Dec 1 to Dec 6

Official dates: kick-off Dec 1, build phase Dec 1 to Dec 6, submission deadline **6 December 2026**. No cut-off time is published and late changes may not be allowed, so treat **Dec 5 evening** as the real deadline and use Dec 6 only as a buffer.

## Originality and disclosure

- Disclose in the README and in the submission's "AI/model/dataset details" field: the scaffold was AI-assisted; everything was built during the window.
- You must be able to explain every part of the code. Walk through `packages/core/src` until you can.
- Do not share the code with other participants.

## Schedule

| Day | Focus |
|---|---|
| Dec 1 | Run `npm install` and `npm run verify` on your own machine. Walk through the core engine, firewall and server. Choose your extras. |
| Dec 2 | Build the first extra (see below). Understand every line you add. |
| Dec 3 | Deploy a live URL. Build a second extra or polish. Add an automated browser test. |
| Dec 4 | Feature freeze at noon. Record the demo video (one main take, one backup). Build the deck. |
| Dec 5 | Fresh clone, `npm ci`, `npm run verify`, `npm start` on a clean machine. Fill in every submission field. **Submit this evening.** Save backups of the repo, video and deck yourself. |
| Dec 6 | Buffer only. Do not plan work for this day. |

## Extras worth considering (pick at most two)

1. **Local ML detection.** Add a transformers.js NER detector behind the `Detector` interface in `detect.ts`, loaded lazily in a web worker. Keep the regex detector as the default and the model as an additive layer. Risk: model download size and first-load time.
2. **Anonymity-set indicator.** Show how many people in a synthetic population share the user's shadow, so residual re-identification risk is visible. Label the population as synthetic.
3. **Automated browser test.** Script the walkthrough with Playwright: request body contents, restricted mode sends nothing, breach contrast. Add it to `npm run verify`.
4. **Second domain.** Reuse the engine for a clinic-intake form to show the architecture is generic.

## Submission fields and where each comes from

| Field the platform may ask for | Source |
|---|---|
| Problem statement, solution overview, key features | `README.md`, `docs/PITCH_OUTLINE.md` |
| Technology stack | `README.md` repository layout; list React, Vite, Express, Zod, TypeScript, Vitest |
| Technical architecture or workflow | `docs/ARCHITECTURE.md` (data-flow diagram) |
| GitHub repository | Public, or access granted to evaluators. Check it opens in a private browser window. |
| Live demo | Deployed URL with `DEMO_MODE=1`. Keep it up through judging. |
| Demo video | `docs/DEMO_SCRIPT.md` |
| Project documentation | `docs/` folder |
| AI/model/dataset details | Claude (AI-assisted development, disclosed above); no ML model in the shipped detector; no external dataset, all applicants are synthetic |

## Claims to keep honest

- The 89.95% figure is agreement with an exact-value reference model on a synthetic population. Never call it accuracy or real-world performance.
- All applicants, names and ID numbers are fictional.
- DataShadow minimizes data; it does not anonymize it.

## Submission checklist

- [ ] Disclosure in README and in the AI/model/dataset field
- [ ] Working app, live URL and local run instructions
- [ ] Demo video, plus a backup recording
- [ ] Presentation
- [ ] Repository accessible to evaluators
- [ ] Fresh-clone `npm run verify` passes
- [ ] Your own backups of every deliverable
- [ ] Submitted by Dec 5 evening
