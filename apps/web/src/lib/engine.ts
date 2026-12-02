import {
  ProfileError,
  auditPayload,
  buildShadow,
  classifyProfile,
  measureDisclosure,
  planExecution,
  scoreFeatures,
  shadowHash,
  validateProfile,
  type AnonymityReport,
  type AuditResult,
  type ComputationStep,
  type Disclosure,
  type NetworkMode,
  type RawProfile,
  type ScoreResult,
  type ShadowPayload,
} from '@datashadow/core';
import { reconstructResult, type ReconstructedReport } from './reconstruct';

export interface ServerReceipt {
  decisionId: string;
  shadowHash: string;
  evaluatedOn: 'server';
  scorer: string;
}

export interface Outcome {
  normalized: RawProfile;
  payload: ShadowPayload;
  /** the exact JSON body that crossed the network, or null when nothing was sent */
  wireBody: string | null;
  audit: AuditResult;
  plan: ComputationStep[];
  result: ScoreResult;
  reconstructed: ReconstructedReport;
  anonymity: AnonymityReport;
  coarsened: boolean;
  executedOn: 'device' | 'server';
  receipt?: ServerReceipt;
  /** true when the server's receipt hash matches what the browser sent */
  receiptVerified?: boolean;
  /** set when a remote run was planned but the browser had to fall back */
  fellBack?: string;
  disclosure: Disclosure;
}

export interface RunOptions {
  /** Suppress regionCode to '00' when synthetic anonymity set is below kMin (default true). */
  autoCoarsen?: boolean;
}

export interface Deps {
  fetch: typeof fetch;
  now: () => Date;
}

const defaultDeps = (): Deps => ({ fetch: globalThis.fetch.bind(globalThis), now: () => new Date() });

/**
 * The whole client-side flow: classify -> validate -> derive -> coarsen ->
 * firewall -> (remote | local) scorecard -> local result reconstruction.
 * Anything that touches raw data is local.
 */
export async function runApplication(
  raw: RawProfile,
  mode: NetworkMode,
  deps: Deps = defaultDeps(),
  opts: RunOptions = {},
): Promise<Outcome> {
  const today = deps.now();
  const errors = validateProfile(raw, today);
  if (Object.keys(errors).length > 0) throw new ProfileError(errors);

  const { payload, normalized, anonymity, coarsened } = await buildShadow(raw, today, {
    autoCoarsen: opts.autoCoarsen ?? true,
  });
  const audit = auditPayload(payload, normalized);
  const plan = planExecution({ mode, firewallOk: audit.ok });
  const scoreStep = plan.find((s) => s.id === 'score')!;

  const classes = classifyProfile(normalized);
  const withheld = classes.filter((c) => c.destination === 'LOCAL_ONLY').map((c) => c.key);
  const derived = classes.filter((c) => c.destination === 'DERIVED_TO_SERVER').map((c) => c.key);

  let wireBody: string | null = null;
  let result: ScoreResult | null = null;
  let receipt: ServerReceipt | undefined;
  let receiptVerified: boolean | undefined;
  let fellBack: string | undefined;
  let executedOn: Outcome['executedOn'] = 'device';

  if (scoreStep.where === 'REMOTE') {
    try {
      const body = JSON.stringify(payload);
      const res = await deps.fetch('/api/score/shadow', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      if (!res.ok) throw new Error(`server returned ${res.status}`);
      const json = (await res.json()) as ScoreResult & { receipt: ServerReceipt };
      wireBody = body;
      result = { score: json.score, decision: json.decision, contributions: json.contributions ?? [], reasons: json.reasons, flags: json.flags ?? [] };
      receipt = json.receipt;
      receiptVerified = receipt?.shadowHash === (await shadowHash(payload));
      executedOn = 'server';
    } catch (e) {
      fellBack = `Server unreachable (${e instanceof Error ? e.message : 'network error'}): scored on this device instead.`;
    }
  }

  if (!result) result = scoreFeatures(payload.features); // identical scorecard, on-device
  const reconstructed = reconstructResult(normalized, payload, result, today);

  return {
    normalized,
    payload,
    wireBody,
    audit,
    plan: plan.map((s) => (s.id === 'score' && executedOn === 'device' ? { ...s, where: 'LOCAL' as const } : s)),
    result,
    reconstructed,
    anonymity,
    coarsened,
    executedOn,
    receipt,
    receiptVerified,
    fellBack,
    disclosure: measureDisclosure(normalized, payload, derived, withheld),
  };
}

export interface BaselineResult {
  decision: ScoreResult['decision'];
  score: number;
  reasons: string[];
}

/** Baseline for comparison only: posts the RAW profile, the way a traditional app would. */
export async function sendBaseline(raw: RawProfile, deps: Deps = defaultDeps()): Promise<BaselineResult> {
  const res = await deps.fetch('/api/score/traditional', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(raw),
  });
  if (!res.ok) throw new Error(res.status === 404 ? 'Baseline endpoint is disabled (DEMO_MODE=0).' : `server returned ${res.status}`);
  return (await res.json()) as BaselineResult;
}

export interface BreachDump {
  shadowDb: { receivedAt: string; payload: ShadowPayload }[];
  rawDb: { receivedAt: string; profile: RawProfile }[];
}

export async function fetchBreachDump(deps: Deps = defaultDeps()): Promise<BreachDump> {
  const res = await deps.fetch('/api/breach-dump');
  if (!res.ok) throw new Error(res.status === 404 ? 'Breach simulation is disabled (DEMO_MODE=0).' : `server returned ${res.status}`);
  return (await res.json()) as BreachDump;
}

export async function resetServer(deps: Deps = defaultDeps()): Promise<void> {
  await deps.fetch('/api/reset', { method: 'POST' }).catch(() => undefined);
}
