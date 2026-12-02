import { timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  THRESHOLDS,
  scanForPII,
  type Decision,
  type ShadowFeatures,
  type ThresholdConfig,
} from '@datashadow/core';

export type DecisionSource = 'working' | 'sample' | 'api';

export interface TenantRecord {
  id: string;
  name: string;
  config: ThresholdConfig;
  createdAt: string;
}

export interface DecisionInput {
  id: string;
  tenantId: string;
  source: DecisionSource;
  createdAt: string;
  decision: Decision;
  score: number;
  shadowHash: string;
  features: ShadowFeatures;
}

export interface RecentDecision {
  id: string;
  source: DecisionSource;
  createdAt: string;
  decision: Decision;
  score: number;
  shadowHash: string;
  features: ShadowFeatures;
}

export interface DayBucket {
  date: string;
  count: number;
  approved: number;
  refer: number;
  declined: number;
}

export interface TenantStats {
  tenant: TenantRecord;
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
  recent: RecentDecision[];
  piiHitsInStored: number;
}

export interface AuditItem {
  decisionId: string;
  shadowHash: string;
  createdAt: string;
  decision: Decision;
  score: number;
  source: DecisionSource;
}

export interface AuditPage {
  total: number;
  limit: number;
  offset: number;
  items: AuditItem[];
}

export interface ShadowStore {
  ensureDemoTenant(apiKeyHash: string | null): TenantRecord;
  findTenantByKeyHash(keyHash: string): TenantRecord | null;
  getTenantById(id: string): TenantRecord | null;
  createTenant(input: {
    id: string;
    name: string;
    apiKeyHash: string;
    config: ThresholdConfig;
    createdAt: string;
  }): TenantRecord;
  updateTenantConfig(id: string, config: ThresholdConfig): TenantRecord | null;
  insertDecision(record: DecisionInput): void;
  insertDecisionsBatch(records: DecisionInput[]): void;
  deleteSampleDecisions(tenantId: string): number;
  getStats(tenantId: string, source?: DecisionSource, now?: Date): TenantStats;
  getAudit(tenantId: string, opts: { source?: DecisionSource; limit: number; offset: number }): AuditPage;
  listAllFeatureJson(): string[];
  close(): void;
}

export const DEMO_TENANT_ID = 'demo-lender';
export const DEMO_TENANT_NAME = 'Demo Lender';

interface TenantRow {
  id: string;
  name: string;
  api_key_hash: string | null;
  config_json: string;
  created_at: string;
}

interface DecisionRow {
  id: string;
  tenant_id: string;
  source: DecisionSource;
  created_at: string;
  decision: Decision;
  score: number;
  shadow_hash: string;
  features_json: string;
}

function parseConfig(json: string): ThresholdConfig {
  const parsed = JSON.parse(json) as Partial<ThresholdConfig>;
  return {
    approve: typeof parsed.approve === 'number' ? parsed.approve : THRESHOLDS.approve,
    refer: typeof parsed.refer === 'number' ? parsed.refer : THRESHOLDS.refer,
  };
}

function toTenant(row: TenantRow): TenantRecord {
  return {
    id: row.id,
    name: row.name,
    config: parseConfig(row.config_json),
    createdAt: row.created_at,
  };
}

function safeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function last14Days(now: Date): string[] {
  const dates: string[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export function createSqliteStore(databasePath: string): ShadowStore {
  if (databasePath !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const db = new Database(databasePath);
  if (databasePath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      api_key_hash TEXT UNIQUE,
      config_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('working', 'sample', 'api')),
      created_at TEXT NOT NULL,
      decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REFER', 'DECLINED')),
      score INTEGER NOT NULL,
      shadow_hash TEXT NOT NULL,
      features_json TEXT NOT NULL,
      FOREIGN KEY (tenant_id) REFERENCES tenants(id)
    );
    CREATE INDEX IF NOT EXISTS idx_decisions_tenant_time ON decisions (tenant_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_decisions_tenant_source ON decisions (tenant_id, source);
  `);

  const insertTenantStmt = db.prepare(
    `INSERT INTO tenants (id, name, api_key_hash, config_json, created_at) VALUES (?, ?, ?, ?, ?)`,
  );
  const updateDemoKeyStmt = db.prepare(`UPDATE tenants SET api_key_hash = ? WHERE id = ?`);
  const getTenantStmt = db.prepare(`SELECT id, name, api_key_hash, config_json, created_at FROM tenants WHERE id = ?`);
  const listActiveTenantsStmt = db.prepare(
    `SELECT id, name, api_key_hash, config_json, created_at FROM tenants WHERE api_key_hash IS NOT NULL`,
  );
  const updateConfigStmt = db.prepare(`UPDATE tenants SET config_json = ? WHERE id = ?`);
  const insertDecisionStmt = db.prepare(
    `INSERT INTO decisions (id, tenant_id, source, created_at, decision, score, shadow_hash, features_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const deleteSampleStmt = db.prepare(`DELETE FROM decisions WHERE tenant_id = ? AND source = 'sample'`);
  const insertBatchTx = db.transaction((records: DecisionInput[]) => {
    for (const r of records) {
      insertDecisionStmt.run(
        r.id,
        r.tenantId,
        r.source,
        r.createdAt,
        r.decision,
        r.score,
        r.shadowHash,
        JSON.stringify(r.features),
      );
    }
  });

  return {
    ensureDemoTenant(apiKeyHash) {
      const existing = getTenantStmt.get(DEMO_TENANT_ID) as TenantRow | undefined;
      if (!existing) {
        const createdAt = new Date().toISOString();
        insertTenantStmt.run(
          DEMO_TENANT_ID,
          DEMO_TENANT_NAME,
          apiKeyHash,
          JSON.stringify(THRESHOLDS),
          createdAt,
        );
        return { id: DEMO_TENANT_ID, name: DEMO_TENANT_NAME, config: { ...THRESHOLDS }, createdAt };
      }
      updateDemoKeyStmt.run(apiKeyHash, DEMO_TENANT_ID);
      return toTenant({ ...existing, api_key_hash: apiKeyHash });
    },

    findTenantByKeyHash(keyHash) {
      const rows = listActiveTenantsStmt.all() as TenantRow[];
      let matched: TenantRow | null = null;
      for (const row of rows) {
        if (row.api_key_hash && safeHexEqual(row.api_key_hash, keyHash)) {
          matched = row;
        }
      }
      return matched ? toTenant(matched) : null;
    },

    getTenantById(id) {
      const row = getTenantStmt.get(id) as TenantRow | undefined;
      return row ? toTenant(row) : null;
    },

    createTenant({ id, name, apiKeyHash, config, createdAt }) {
      insertTenantStmt.run(id, name, apiKeyHash, JSON.stringify(config), createdAt);
      return { id, name, config, createdAt };
    },

    updateTenantConfig(id, config) {
      const res = updateConfigStmt.run(JSON.stringify(config), id);
      if (res.changes === 0) return null;
      const row = getTenantStmt.get(id) as TenantRow | undefined;
      return row ? toTenant(row) : null;
    },

    insertDecision(r) {
      insertDecisionStmt.run(
        r.id,
        r.tenantId,
        r.source,
        r.createdAt,
        r.decision,
        r.score,
        r.shadowHash,
        JSON.stringify(r.features),
      );
    },

    insertDecisionsBatch(records) {
      insertBatchTx(records);
    },

    deleteSampleDecisions(tenantId) {
      return deleteSampleStmt.run(tenantId).changes;
    },

    getStats(tenantId, source, now = new Date()) {
      const tenant = this.getTenantById(tenantId);
      if (!tenant) throw new Error(`Unknown tenant: ${tenantId}`);

      const rows = (
        source
          ? db
              .prepare(
                `SELECT id, tenant_id, source, created_at, decision, score, shadow_hash, features_json
                 FROM decisions WHERE tenant_id = ? AND source = ?
                 ORDER BY created_at DESC, rowid DESC`,
              )
              .all(tenantId, source)
          : db
              .prepare(
                `SELECT id, tenant_id, source, created_at, decision, score, shadow_hash, features_json
                 FROM decisions WHERE tenant_id = ?
                 ORDER BY created_at DESC, rowid DESC`,
              )
              .all(tenantId)
      ) as DecisionRow[];

      const byDecision: Record<Decision, number> = { APPROVED: 0, REFER: 0, DECLINED: 0 };
      const byIncomeBand: Record<string, number> = {};
      const byRegionCode: Record<string, number> = {};
      const byEmploymentType: Record<string, number> = {};
      const days = last14Days(now);
      const dayMap = new Map<string, DayBucket>(
        days.map((date) => [date, { date, count: 0, approved: 0, refer: 0, declined: 0 }]),
      );

      let scoreSum = 0;
      let piiHitsInStored = 0;
      const recent: RecentDecision[] = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]!;
        byDecision[r.decision]++;
        scoreSum += r.score;
        piiHitsInStored += scanForPII(r.features_json).length;

        const features = JSON.parse(r.features_json) as ShadowFeatures;
        byIncomeBand[features.incomeBand] = (byIncomeBand[features.incomeBand] ?? 0) + 1;
        byRegionCode[features.regionCode] = (byRegionCode[features.regionCode] ?? 0) + 1;
        byEmploymentType[features.employmentType] = (byEmploymentType[features.employmentType] ?? 0) + 1;

        const bucket = dayMap.get(r.created_at.slice(0, 10));
        if (bucket) {
          bucket.count++;
          if (r.decision === 'APPROVED') bucket.approved++;
          else if (r.decision === 'REFER') bucket.refer++;
          else bucket.declined++;
        }

        if (recent.length < 20) {
          recent.push({
            id: r.id,
            source: r.source,
            createdAt: r.created_at,
            decision: r.decision,
            score: r.score,
            shadowHash: r.shadow_hash,
            features,
          });
        }
      }

      const total = rows.length;
      return {
        tenant,
        total,
        byDecision,
        approvalRate: total > 0 ? byDecision.APPROVED / total : 0,
        referralRate: total > 0 ? byDecision.REFER / total : 0,
        declineRate: total > 0 ? byDecision.DECLINED / total : 0,
        averageScore: total > 0 ? Math.round((scoreSum / total) * 100) / 100 : 0,
        byIncomeBand,
        byRegionCode,
        byEmploymentType,
        perDay: days.map((d) => dayMap.get(d)!),
        recent,
        piiHitsInStored,
      };
    },

    getAudit(tenantId, { source, limit, offset }) {
      const totalRow = (
        source
          ? db.prepare(`SELECT COUNT(*) as n FROM decisions WHERE tenant_id = ? AND source = ?`).get(tenantId, source)
          : db.prepare(`SELECT COUNT(*) as n FROM decisions WHERE tenant_id = ?`).get(tenantId)
      ) as { n: number };

      const rows = (
        source
          ? db
              .prepare(
                `SELECT id, shadow_hash, created_at, decision, score, source
                 FROM decisions WHERE tenant_id = ? AND source = ?
                 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
              )
              .all(tenantId, source, limit, offset)
          : db
              .prepare(
                `SELECT id, shadow_hash, created_at, decision, score, source
                 FROM decisions WHERE tenant_id = ?
                 ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
              )
              .all(tenantId, limit, offset)
      ) as Pick<DecisionRow, 'id' | 'shadow_hash' | 'created_at' | 'decision' | 'score' | 'source'>[];

      return {
        total: totalRow.n,
        limit,
        offset,
        items: rows.map((r) => ({
          decisionId: r.id,
          shadowHash: r.shadow_hash,
          createdAt: r.created_at,
          decision: r.decision,
          score: r.score,
          source: r.source,
        })),
      };
    },

    listAllFeatureJson() {
      const rows = db.prepare(`SELECT features_json FROM decisions`).all() as { features_json: string }[];
      return rows.map((r) => r.features_json);
    },

    close() {
      db.close();
    },
  };
}
