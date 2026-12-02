import { FIELD_CATALOG, scanForPII, type RawKey } from '@datashadow/core';
import type { BreachDump } from '../lib/engine';

interface Props {
  dump: BreachDump | null;
  busy: boolean;
  error: string;
  onRun: () => void;
}

const EXPOSED: Set<RawKey> = new Set(FIELD_CATALOG.filter((f) => f.sensitivity !== 'NON_SENSITIVE').map((f) => f.key));
const LABELS = new Map(FIELD_CATALOG.map((f) => [f.key as string, f.label]));

function flatten(o: Record<string, unknown>, prefix = ''): [string, string][] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? flatten(v as Record<string, unknown>, `${prefix}${k}.`)
      : [[`${prefix}${k}`, typeof v === 'string' ? v : JSON.stringify(v)] as [string, string]],
  );
}

export function BreachSimulator({ dump, busy, error, onRun }: Props) {
  const raw = dump?.rawDb.at(-1)?.profile;
  const shadow = dump?.shadowDb.at(-1)?.payload;
  const rawHits = dump ? scanForPII(JSON.stringify(dump.rawDb)).length : 0;
  const shadowHits = dump ? scanForPII(JSON.stringify(dump.shadowDb.map((s) => s.payload.features))).length : 0;

  return (
    <section className="breach" aria-labelledby="breach-title">
      <h2 id="breach-title">If the database leaks</h2>
      <p className="section-lede">
        Store this application both ways, then read each database the way an attacker with access would. The traditional store is a stand-in for an app that accepts the raw form.
      </p>
      <button type="button" className="secondary" onClick={onRun} disabled={busy}>
        {busy ? 'Running…' : dump ? 'Run it again' : 'Simulate a breach'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {dump && raw && shadow && (
        <div className="breach-grid">
          <div className="store danger">
            <h3>Traditional database</h3>
            <p className="store-count">{rawHits} personal identifiers found by the scanner</p>
            <dl>
              {Object.entries(raw).map(([k, v]) => (
                <div key={k} className={EXPOSED.has(k as RawKey) ? 'exposed' : ''}>
                  <dt>{LABELS.get(k) ?? k}</dt>
                  <dd>{String(v) || '(empty)'}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="store safe">
            <h3>DataShadow database</h3>
            <p className="store-count">{shadowHits} personal identifiers found by the scanner</p>
            <dl>
              {flatten(shadow.features as unknown as Record<string, unknown>).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="store-foot">There is no name, ID, contact detail or exact amount to steal. Bands and yes/no checks only.</p>
          </div>
        </div>
      )}
    </section>
  );
}
