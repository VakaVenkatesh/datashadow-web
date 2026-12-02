import type { AnonymityReport } from '@datashadow/core';
import type { LedgerRow } from '../lib/ledger';

export function Ledger({
  rows,
  anonymity,
  autoCoarsen,
  onToggleCoarsen,
}: {
  rows: LedgerRow[];
  anonymity?: AnonymityReport | null;
  autoCoarsen?: boolean;
  onToggleCoarsen?: (next: boolean) => void;
}) {
  const stays = rows.filter((r) => r.destination === 'LOCAL_ONLY').length;
  const derived = rows.filter((r) => r.destination === 'DERIVED_TO_SERVER').length;
  const plain = rows.filter((r) => r.destination === 'SERVER_OK').length;

  return (
    <section className="ledger" aria-labelledby="ledger-title">
      <h2 id="ledger-title">What the server would receive</h2>
      <p className="ledger-summary">
        <strong>{stays}</strong> of {rows.length} fields never leave this device.{' '}
        <strong>{derived}</strong> leave only as a band or a check.{' '}
        {plain} {plain === 1 ? 'is a plain category' : 'are plain categories'}.
      </p>
      {anonymity && (
        <div className={`anonymity-bar${anonymity.isSmallSet ? ' warn' : ''}`}>
          <p>
            <strong>Synthetic anonymity set:</strong> {anonymity.effectiveMatches} of {anonymity.cohortSize.toLocaleString()} synthetic applicants share this shadow
            {anonymity.regionSuppressed ? ` (postal circle suppressed from ${anonymity.exactMatches} -> ${anonymity.coarsenedMatches} matches)` : ''}.
          </p>
          {onToggleCoarsen && (
            <label className="coarsen-toggle">
              <input
                type="checkbox"
                checked={Boolean(autoCoarsen)}
                onChange={(e) => onToggleCoarsen(e.target.checked)}
              />
              Auto-suppress postal circle when fewer than {anonymity.kMin} match
            </label>
          )}
        </div>
      )}

      <div className="ledger-head" aria-hidden="true">
        <span>Field</span>
        <span>You typed</span>
        <span>Server receives</span>
      </div>
      <ul className="ledger-rows">
        {rows.map((r) => (
          <li key={r.key} className={`ledger-row dest-${r.destination}`} title={r.rationale}>
            <span className="cell-field">
              {r.label}
              <small>{r.tag}</small>
            </span>
            <span className="cell-typed">{r.typed || <em>empty</em>}</span>
            <span className="cell-sent">
              {r.destination === 'LOCAL_ONLY' ? (
                <span className="bar">
                  <span className="sr-only">Nothing is sent. </span>stays here
                </span>
              ) : (
                <span className="sent">{r.sent ?? '…'}</span>
              )}
            </span>
            {r.findings && <span className="cell-note">{r.findings}. All of it stays on this device.</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
