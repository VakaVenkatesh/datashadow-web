import type { Decision, ShadowFeatures, ShadowPayload, ThresholdConfig } from '@datashadow/core';

export type DecisionSource = 'working' | 'sample' | 'api';

export interface TenantInfo {
  id: string;
  name: string;
  config: ThresholdConfig;
  createdAt: string;
}

export interface DayBucket {
  date: string;
  count: number;
  approved: number;
  refer: number;
  declined: number;
}

export interface RecentDecisionItem {
  id: string;
  source: DecisionSource;
  createdAt: string;
  decision: Decision;
  score: number;
  shadowHash: string;
  features: ShadowFeatures;
}

export interface TenantStatsResponse {
  tenant: TenantInfo;
  total: number;
  byDecision: Record<Decision, number>;
  approvalRate: number;
  referralRate: number;
  declineRate: number;
  averageScore: number;
  byIncomeBand: Record<string, number>;
  byRegionCode: Record<string, number>;
  byEmploymentType: Record<string, number>;
  perDay: DayBucket[];
  recent: RecentDecisionItem[];
  piiHitsInStored: number;
}

const API_KEY_STORAGE = 'datashadow.apiKey';
const ADMIN_TOKEN_STORAGE = 'datashadow.adminToken';

let cachedDemoKey: string | null = null;

export function readStoredApiKey(): string {
  try {
    return window.sessionStorage.getItem(API_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function writeStoredApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) window.sessionStorage.setItem(API_KEY_STORAGE, trimmed);
    else window.sessionStorage.removeItem(API_KEY_STORAGE);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

export function readStoredAdminToken(): string {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function writeStoredAdminToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (trimmed) window.sessionStorage.setItem(ADMIN_TOKEN_STORAGE, trimmed);
    else window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE);
  } catch {
    // Ignore storage errors.
  }
}

export async function fetchHealth(): Promise<{ ok: boolean; demoMode: boolean }> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return (await res.json()) as { ok: boolean; demoMode: boolean };
}

export async function fetchDemoKey(forceRefresh = false): Promise<string | null> {
  if (cachedDemoKey && !forceRefresh) return cachedDemoKey;
  const res = await fetch('/api/demo/key');
  if (!res.ok) return null;
  const json = (await res.json()) as { apiKey?: string };
  cachedDemoKey = json.apiKey ?? null;
  return cachedDemoKey;
}

export async function resolveActiveKey(demoMode: boolean): Promise<{ key: string | null; isDemo: boolean }> {
  const stored = readStoredApiKey();
  if (stored) return { key: stored, isDemo: false };
  if (demoMode) {
    const demoKey = await fetchDemoKey();
    return { key: demoKey, isDemo: true };
  }
  return { key: null, isDemo: false };
}

async function fetchAuthed(
  url: string,
  demoMode: boolean,
  init?: RequestInit,
): Promise<Response> {
  const resolved = await resolveActiveKey(demoMode);
  if (!resolved.key) {
    throw new Error('No API key configured. Enter a tenant API key on the Settings page.');
  }
  const send = (key: string) =>
    fetch(url, {
      ...init,
      headers: {
        ...(init?.headers ?? {}),
        authorization: `Bearer ${key}`,
      },
    });

  let res = await send(resolved.key);
  if (res.status === 401 && resolved.isDemo && demoMode) {
    const refreshed = await fetchDemoKey(true);
    if (refreshed) res = await send(refreshed);
  }
  return res;
}

export async function fetchTenantStats(
  demoMode: boolean,
  source?: DecisionSource,
): Promise<TenantStatsResponse> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  const res = await fetchAuthed(`/api/v1/stats${qs}`, demoMode);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ? `Server error: ${body.error}` : `Request failed (${res.status})`);
  }
  return (await res.json()) as TenantStatsResponse;
}

export async function loadSampleTraffic(): Promise<{ inserted: number }> {
  const res = await fetch('/api/demo/sample-traffic', { method: 'POST' });
  if (!res.ok) throw new Error(`Could not load sample traffic (${res.status})`);
  return (await res.json()) as { inserted: number };
}

export async function clearSampleTraffic(): Promise<{ deleted: number }> {
  const res = await fetch('/api/demo/sample-traffic', { method: 'DELETE' });
  if (!res.ok) throw new Error(`Could not clear sample traffic (${res.status})`);
  return (await res.json()) as { deleted: number };
}

export async function scoreWithApiV1(demoMode: boolean, payload: ShadowPayload): Promise<unknown> {
  const res = await fetchAuthed('/api/v1/score', demoMode, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({ error: 'invalid_response' }));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return json;
}

export async function createTenantApi(
  adminToken: string,
  input: { name: string; config?: ThresholdConfig },
): Promise<TenantInfo & { apiKey: string }> {
  const res = await fetch('/api/admin/tenants', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-admin-token': adminToken,
    },
    body: JSON.stringify(input),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return json as TenantInfo & { apiKey: string };
}

export async function updateTenantConfigApi(
  adminToken: string,
  tenantId: string,
  config: ThresholdConfig,
): Promise<TenantInfo> {
  const res = await fetch(`/api/admin/tenants/${encodeURIComponent(tenantId)}/config`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      'x-admin-token': adminToken,
    },
    body: JSON.stringify(config),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return json as TenantInfo;
}
