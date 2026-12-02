import { scanForPII } from './detect';
import { SHADOW_FEATURE_KEYS } from './scorecard';
import type { RawProfile } from './types';
import { stripSeparators } from './validators';

export interface AuditCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface AuditResult {
  ok: boolean;
  checks: AuditCheck[];
  violations: string[];
}

const TOP_KEYS = ['v', 'sessionId', 'commitment', 'features'];
const ID_LIKE: (keyof RawProfile)[] = ['aadhaar', 'pan', 'email', 'phone', 'pincode', 'dob'];
const TEXT_LIKE: (keyof RawProfile)[] = ['fullName', 'address', 'notes'];
const MONEY: (keyof RawProfile)[] = ['monthlyIncome', 'monthlyObligations', 'loanAmount'];

function sameKeys(obj: object, allowed: readonly string[]): boolean {
  const k = Object.keys(obj).sort();
  const a = [...allowed].sort();
  return k.length === a.length && k.every((x, i) => x === a[i]);
}

function tokens(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Last line of defence, run in the browser immediately before any network
 * call. Fails closed: if the outgoing payload contains anything that matches a
 * raw value the user typed (or looks like an identifier), the send is blocked.
 */
export function auditPayload(payload: unknown, raw: RawProfile): AuditResult {
  const checks: AuditCheck[] = [];
  const violations: string[] = [];
  const add = (name: string, ok: boolean, detail?: string) => {
    checks.push({ name, ok, detail });
    if (!ok) violations.push(detail ? `${name}: ${detail}` : name);
  };

  // 1. Strict shape: exactly the allow-listed keys, nothing else.
  const p = payload as Record<string, unknown> | null;
  const f = p && typeof p === 'object' ? (p.features as Record<string, unknown> | undefined) : undefined;
  const shapeOk =
    !!p &&
    typeof p === 'object' &&
    sameKeys(p, TOP_KEYS) &&
    !!f &&
    typeof f === 'object' &&
    sameKeys(f, SHADOW_FEATURE_KEYS);
  add('Allow-listed schema only', shapeOk, shapeOk ? undefined : 'unexpected or missing keys');
  if (!shapeOk) return { ok: false, checks, violations };

  // Serialize features only: sessionId / commitment are random / one-way hashes.
  const featureJson = JSON.stringify(f);
  const compact = stripSeparators(featureJson).toLowerCase();
  const featureTokens = new Set(tokens(featureJson));

  // 2. Identifier-like raw values must not appear as substrings.
  const leakedIds = ID_LIKE.filter((k) => {
    const v = stripSeparators(String(raw[k])).toLowerCase();
    return v.length >= 6 && compact.includes(v);
  });
  add('No raw identifier present', leakedIds.length === 0, leakedIds.join(', ') || undefined);

  // 3. Name / address / notes words must not appear as tokens.
  const leakedText = TEXT_LIKE.filter((k) =>
    tokens(String(raw[k])).some((t) => t.length >= 4 && featureTokens.has(t)),
  );
  add('No raw name / address / free text', leakedText.length === 0, leakedText.join(', ') || undefined);

  // 4. Exact money amounts must not appear.
  const leakedMoney = MONEY.filter((k) => {
    const n = Math.round(Number(raw[k]));
    return n >= 1000 && featureTokens.has(String(n));
  });
  add('No exact financial amount', leakedMoney.length === 0, leakedMoney.join(', ') || undefined);

  // 5. Independent PII scan of the outgoing features.
  const spans = scanForPII(featureJson);
  add('PII scanner finds nothing', spans.length === 0, spans.map((s) => s.type).join(', ') || undefined);

  return { ok: violations.length === 0, checks, violations };
}
