import type { NetworkMode } from './types';

export type Where = 'LOCAL' | 'REMOTE';

export interface ComputationStep {
  id: 'classify' | 'validate-ids' | 'derive' | 'firewall' | 'score';
  label: string;
  where: Where;
  reason: string;
}

export interface ExecutionContext {
  mode: NetworkMode;
  /** result of the payload firewall; a failed audit forces local execution */
  firewallOk?: boolean;
}

/**
 * Automatic execution planner. Anything that touches raw data is pinned to the
 * device. The only step that may run remotely is the eligibility scorecard,
 * and only when (a) the network is usable, (b) policy allows it, and (c) the
 * payload firewall passed. Otherwise the same scorecard runs on-device.
 */
export function planExecution(ctx: ExecutionContext): ComputationStep[] {
  const { mode, firewallOk = true } = ctx;
  let scoreWhere: Where = 'REMOTE';
  let scoreReason = 'Scorecard only needs the derived shadow, so it can run on the server.';
  if (mode === 'offline') {
    scoreWhere = 'LOCAL';
    scoreReason = 'No connectivity: running the identical scorecard on-device.';
  } else if (mode === 'restricted') {
    scoreWhere = 'LOCAL';
    scoreReason = 'Restricted network policy: remote computation is blocked, so the scorecard runs on-device.';
  } else if (!firewallOk) {
    scoreWhere = 'LOCAL';
    scoreReason = 'Payload firewall failed: failing closed and keeping everything on-device.';
  }
  return [
    { id: 'classify', label: 'Classify fields', where: 'LOCAL', reason: 'Classification inspects raw values, so it never leaves the device.' },
    { id: 'validate-ids', label: 'Verify ID checksums', where: 'LOCAL', reason: 'Needs the raw Aadhaar/PAN; only a valid/invalid flag is derived.' },
    { id: 'derive', label: 'Derive bands and ratios', where: 'LOCAL', reason: 'Needs exact income, obligations and loan terms.' },
    { id: 'firewall', label: 'Payload firewall audit', where: 'LOCAL', reason: 'Checks the outgoing payload against the raw values before any send.' },
    { id: 'score', label: 'Eligibility scorecard', where: scoreWhere, reason: scoreReason },
  ];
}
