import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  THRESHOLDS,
  buildShadow,
  exactFeatures,
  mulberry32,
  normalizeProfile,
  randomHex,
  referenceScore,
  scoreFeatures,
  shadowHash,
  syntheticProfile,
  validateProfile,
  type RawProfile,
  type ShadowPayload,
} from '@datashadow/core';
import {
  DEMO_TENANT_ID,
  DEMO_TENANT_NAME,
  createSqliteStore,
  type DecisionInput,
  type DecisionSource,
  type ShadowStore,
  type TenantRecord,
} from './db';
import { createTenantSchema, rawSchema, shadowSchema, sourceFilterSchema, thresholdsSchema } from './schema';
import {
  DEFAULT_RATE_LIMIT,
  RateLimiter,
  generateApiKey,
  hashApiKey,
  timingSafeTokenEqual,
  type RateLimitOptions,
} from './security';

export interface AppOptions {
  /** Enables the baseline endpoint, breach-dump, and demo tenant helpers. Never enable in production. */
  demoMode: boolean;
  /** Directory with the built web app, served if it exists. */
  staticDir?: string;
  /** SQLite file path (or ':memory:'). */
  databasePath?: string;
  /** Optional injected store (for tests). */
  store?: ShadowStore;
  /** Admin token for /api/admin/* endpoints. If unset, admin endpoints return 404. */
  adminToken?: string;
  /** Optional rate limit overrides for /api/v1. */
  rateLimit?: RateLimitOptions;
}

interface StoredShadow {
  receivedAt: string;
  payload: ShadowPayload;
}
interface StoredRaw {
  receivedAt: string;
  profile: RawProfile;
}

const CAP = 500;
const push = <T>(arr: T[], v: T) => {
  arr.push(v);
  if (arr.length > CAP) arr.shift();
};

export function createApp(opts: AppOptions) {
  const app = express();
  const dbPath =
    opts.databasePath ??
    process.env.DATABASE_PATH ??
    (process.env.VITEST ? ':memory:' : './data/datashadow.db');
  const store = opts.store ?? createSqliteStore(dbPath);
  const rateLimiter = new RateLimiter(opts.rateLimit ?? DEFAULT_RATE_LIMIT);
  app.locals.store = store;

  let demoApiKey: string | null = null;
  try {
    if (opts.demoMode) {
      demoApiKey = generateApiKey();
      store.ensureDemoTenant(hashApiKey(demoApiKey));
    } else {
      store.ensureDemoTenant(null);
    }
  } catch (err) {
    console.error('Failed to initialize demo tenant:', err instanceof Error ? err.message : 'db_error');
  }

  const persistDecisionSafe = (record: DecisionInput) => {
    try {
      store.insertDecision(record);
    } catch (err) {
      console.error('Failed to persist decision:', err instanceof Error ? err.message : 'db_error');
    }
  };

  // In-memory "databases" for the demo. What the server stores is exactly what
  // it received, so the breach-dump shows what an attacker with DB access gets.
  const shadowDb: StoredShadow[] = [];
  const rawDb: StoredRaw[] = [];

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
    );
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, demoMode: opts.demoMode });
  });

  // ---- DataShadow path: the server only ever sees the shadow. ----
  app.post('/api/score/shadow', async (req, res) => {
    const parsed = shadowSchema.safeParse(req.body);
    if (!parsed.success) {
      // Report only where and why validation failed. Never echo submitted values.
      res.status(400).json({
        error: 'invalid_shadow',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
      return;
    }
    const payload = parsed.data as unknown as ShadowPayload;
    const result = scoreFeatures(payload.features);
    const decisionId = randomHex(8);
    const receiptHash = await shadowHash(payload);
    const nowIso = new Date().toISOString();
    push(shadowDb, { receivedAt: nowIso, payload });
    if (opts.demoMode) {
      persistDecisionSafe({
        id: decisionId,
        tenantId: DEMO_TENANT_ID,
        source: 'working',
        createdAt: nowIso,
        decision: result.decision,
        score: result.score,
        shadowHash: receiptHash,
        features: payload.features,
      });
    }
    res.json({
      decision: result.decision,
      score: result.score,
      reasons: result.reasons,
      flags: result.flags,
      contributions: result.contributions,
      receipt: {
        decisionId,
        shadowHash: receiptHash,
        evaluatedOn: 'server',
        scorer: 'scorecard-v1',
      },
    });
  });

  // ---- Authenticated tenant API (/api/v1/*) ----
  type AuthedRequest = Request & { tenant?: TenantRecord };

  const extractBearer = (req: Request): string | null => {
    const auth = req.header('authorization');
    if (!auth) return null;
    const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
    return m ? m[1]! : null;
  };

  app.use('/api/v1', (req: AuthedRequest, res, next) => {
    const token = extractBearer(req);
    const keyHash = token ? hashApiKey(token) : undefined;
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    if (!rateLimiter.check(ip, keyHash)) {
      res.status(429).json({ error: 'rate_limited' });
      return;
    }
    if (!token || !token.startsWith('dsk_') || !keyHash) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    try {
      const tenant = store.findTenantByKeyHash(keyHash);
      if (!tenant) {
        res.status(401).json({ error: 'unauthorized' });
        return;
      }
      req.tenant = tenant;
      next();
    } catch {
      res.status(500).json({ error: 'server_error' });
    }
  });

  app.post('/api/v1/score', async (req: AuthedRequest, res) => {
    const parsed = shadowSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'invalid_shadow',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
      return;
    }
    const tenant = req.tenant!;
    const payload = parsed.data as unknown as ShadowPayload;
    const result = scoreFeatures(payload.features, tenant.config);
    const decisionId = randomHex(8);
    const receiptHash = await shadowHash(payload);
    persistDecisionSafe({
      id: decisionId,
      tenantId: tenant.id,
      source: 'api',
      createdAt: new Date().toISOString(),
      decision: result.decision,
      score: result.score,
      shadowHash: receiptHash,
      features: payload.features,
    });
    res.json({
      decision: result.decision,
      score: result.score,
      reasons: result.reasons,
      flags: result.flags,
      contributions: result.contributions,
      receipt: {
        decisionId,
        shadowHash: receiptHash,
        evaluatedOn: 'server',
        scorer: 'scorecard-v1',
      },
    });
  });

  app.get('/api/v1/stats', (req: AuthedRequest, res) => {
    const rawSource = req.query.source;
    let source: DecisionSource | undefined;
    if (rawSource !== undefined && rawSource !== '') {
      const parsed = sourceFilterSchema.safeParse(rawSource);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid_source' });
        return;
      }
      source = parsed.data;
    }
    try {
      res.json(store.getStats(req.tenant!.id, source));
    } catch {
      res.status(500).json({ error: 'server_error' });
    }
  });

  app.get('/api/v1/audit', (req: AuthedRequest, res) => {
    const rawSource = req.query.source;
    let source: DecisionSource | undefined;
    if (rawSource !== undefined && rawSource !== '') {
      const parsed = sourceFilterSchema.safeParse(rawSource);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid_source' });
        return;
      }
      source = parsed.data;
    }
    const rawLimit = Number(req.query.limit ?? 20);
    const rawOffset = Number(req.query.offset ?? 0);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 20;
    const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
    try {
      res.json(store.getAudit(req.tenant!.id, { source, limit, offset }));
    } catch {
      res.status(500).json({ error: 'server_error' });
    }
  });

  // ---- Admin endpoints (gated by ADMIN_TOKEN) ----
  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const configured = opts.adminToken ?? process.env.ADMIN_TOKEN;
    if (!configured) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const provided = req.header('x-admin-token');
    if (!provided || !timingSafeTokenEqual(provided, configured)) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    next();
  };

  app.post('/api/admin/tenants', requireAdmin, (req, res) => {
    const parsed = createTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'invalid_tenant',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
      return;
    }
    const id = randomHex(8);
    const apiKey = generateApiKey();
    const config = parsed.data.config ?? { ...THRESHOLDS };
    const createdAt = new Date().toISOString();
    try {
      const tenant = store.createTenant({
        id,
        name: parsed.data.name,
        apiKeyHash: hashApiKey(apiKey),
        config,
        createdAt,
      });
      res.status(201).json({ ...tenant, apiKey });
    } catch {
      res.status(500).json({ error: 'server_error' });
    }
  });

  app.patch('/api/admin/tenants/:id/config', requireAdmin, (req, res) => {
    const parsed = thresholdsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'invalid_config',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
      return;
    }
    try {
      const updated = store.updateTenantConfig(req.params.id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json(updated);
    } catch {
      res.status(500).json({ error: 'server_error' });
    }
  });

  if (opts.demoMode) {
    app.get('/api/demo/key', (_req, res) => {
      if (!demoApiKey) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.json({ apiKey: demoApiKey, tenantId: DEMO_TENANT_ID, tenantName: DEMO_TENANT_NAME });
    });

    app.post('/api/demo/sample-traffic', async (_req, res) => {
      try {
        const tenant = store.getTenantById(DEMO_TENANT_ID);
        const config = tenant?.config ?? THRESHOLDS;
        const now = new Date();
        const rng = mulberry32(Date.now() ^ 0x5f3759df);
        const count = 200;
        const batch: DecisionInput[] = [];
        for (let i = 0; i < count; i++) {
          const dayOffset = Math.floor(rng() * 14);
          const created = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dayOffset, Math.floor(rng() * 24), Math.floor(rng() * 60)),
          );
          const profile = syntheticProfile(rng, now);
          const { payload } = await buildShadow(profile, now);
          const result = scoreFeatures(payload.features, config);
          batch.push({
            id: randomHex(8),
            tenantId: DEMO_TENANT_ID,
            source: 'sample',
            createdAt: created.toISOString(),
            decision: result.decision,
            score: result.score,
            shadowHash: await shadowHash(payload),
            features: payload.features,
          });
        }
        store.insertDecisionsBatch(batch);
        res.status(201).json({ inserted: batch.length });
      } catch {
        res.status(500).json({ error: 'server_error' });
      }
    });

    app.delete('/api/demo/sample-traffic', (_req, res) => {
      try {
        const deleted = store.deleteSampleDecisions(DEMO_TENANT_ID);
        res.json({ deleted });
      } catch {
        res.status(500).json({ error: 'server_error' });
      }
    });

    // ---- Baseline path (for the side-by-side comparison only). ----
    app.post('/api/score/traditional', (req, res) => {
      res.setHeader('X-DataShadow-Baseline', 'true');
      const parsed = rawSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'invalid_profile', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })) });
        return;
      }
      const profile = normalizeProfile(parsed.data as RawProfile);
      if (Object.keys(validateProfile(profile)).length > 0) {
        res.status(400).json({ error: 'invalid_profile' });
        return;
      }
      push(rawDb, { receivedAt: new Date().toISOString(), profile });
      const result = referenceScore(exactFeatures(profile));
      res.json({ decision: result.decision, score: result.score, reasons: result.reasons, flags: result.flags });
    });

    // What an attacker with read access to both databases would obtain.
    app.get('/api/breach-dump', (_req, res) => {
      res.json({ shadowDb, rawDb });
    });

    app.post('/api/reset', (_req, res) => {
      shadowDb.length = 0;
      rawDb.length = 0;
      res.json({ ok: true });
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  const staticDir = opts.staticDir;
  if (staticDir && existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // Never leak internals or request bodies in errors.
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({ error: err.type === 'entity.too.large' ? 'payload_too_large' : status === 400 ? 'bad_request' : 'server_error' });
  });

  return app;
}
