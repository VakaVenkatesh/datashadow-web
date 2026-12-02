import { useCallback, useEffect, useState, type Ref } from 'react';
import {
  clearSampleTraffic,
  fetchHealth,
  fetchTenantStats,
  loadSampleTraffic,
  type DecisionSource,
  type TenantStatsResponse,
} from '../lib/saasApi';

type SourceFilter = 'all' | DecisionSource;

const SOURCE_FILTERS: { id: SourceFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'working', label: 'Working' },
  { id: 'sample', label: 'Sample' },
  { id: 'api', label: 'API' },
];

const pct = (r: number) => `${(r * 100).toFixed(1)}%`;

function sortedEntries(map: Record<string, number>): [string, number][] {
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

export function DashboardPage({
  active,
  headingRef,
  refreshSignal = 0,
}: {
  active: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  refreshSignal?: number;
}) {
  const [demoMode, setDemoMode] = useState(true);
  const [source, setSource] = useState<SourceFilter>('all');
  const [stats, setStats] = useState<TenantStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const health = await fetchHealth();
      setDemoMode(health.demoMode);
      const data = await fetchTenantStats(health.demoMode, source === 'all' ? undefined : source);
      setStats(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load dashboard metrics.');
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    if (active) {
      void load();
    }
  }, [active, load, refreshSignal]);

  async function handleLoadSample() {
    setSampleBusy(true);
    setError('');
    try {
      await loadSampleTraffic();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load sample traffic.');
    } finally {
      setSampleBusy(false);
    }
  }

  async function handleClearSample() {
    setSampleBusy(true);
    setError('');
    try {
      await clearSampleTraffic();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear sample traffic.');
    } finally {
      setSampleBusy(false);
    }
  }

  const maxDay = stats ? Math.max(1, ...stats.perDay.map((d) => d.count)) : 1;
  const hasSampleRows = stats ? stats.recent.some((r) => r.source === 'sample') || source === 'sample' : false;

  return (
    <div hidden={!active}>
      <main className="saas-main">
        <section className="intro">
          <h1 ref={headingRef} tabIndex={-1}>
            Lender Dashboard
          </h1>
          <p>
            Aggregate decisions and band distributions stored on the server. No names, IDs, contact details, or exact financial figures are ever stored.
          </p>
        </section>

        <section className="panel toolbar-panel" aria-label="Dashboard controls">
          <div className="toolbar-row">
            <div className="filter-group" role="group" aria-label="Filter by source">
              {SOURCE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip${source === f.id ? ' chip-active' : ''}`}
                  aria-pressed={source === f.id}
                  onClick={() => setSource(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="toolbar-actions">
              <button type="button" className="secondary" onClick={() => void load()} disabled={loading || sampleBusy}>
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
              {demoMode && (
                <>
                  <button type="button" className="secondary" onClick={() => void handleLoadSample()} disabled={sampleBusy || loading}>
                    {sampleBusy ? 'Working…' : 'Load sample traffic'}
                  </button>
                  <button type="button" className="secondary" onClick={() => void handleClearSample()} disabled={sampleBusy || loading}>
                    Clear sample traffic
                  </button>
                </>
              )}
            </div>
          </div>
          {stats && (
            <p className="tenant-line">
              Active tenant: <strong>{stats.tenant.name}</strong> · Approve ≥ {stats.tenant.config.approve} · Refer ≥ {stats.tenant.config.refer}
            </p>
          )}
        </section>

        {error && (
          <p className="panel error" role="alert">
            {error}
          </p>
        )}

        {hasSampleRows && (
          <p className="sample-banner" role="note">
            Showing <strong>synthetic sample data</strong> generated for demonstration; sample traffic is not real customer usage.
          </p>
        )}

        {loading && !stats ? (
          <p className="panel empty">Loading dashboard metrics…</p>
        ) : stats && stats.total === 0 ? (
          <p className="panel empty">No decisions yet. Run an application on the Working page.</p>
        ) : stats ? (
          <>
            <section className="stat-grid" aria-label="Summary statistics">
              <div className="panel stat-card">
                <span className="stat-label">Total decisions</span>
                <strong className="stat-val">{stats.total}</strong>
              </div>
              <div className="panel stat-card">
                <span className="stat-label">Approval rate</span>
                <strong className="stat-val ok">{pct(stats.approvalRate)}</strong>
                <span className="stat-sub">{stats.byDecision.APPROVED} approved</span>
              </div>
              <div className="panel stat-card">
                <span className="stat-label">Referral rate</span>
                <strong className="stat-val warn">{pct(stats.referralRate)}</strong>
                <span className="stat-sub">{stats.byDecision.REFER} referred</span>
              </div>
              <div className="panel stat-card">
                <span className="stat-label">Average score</span>
                <strong className="stat-val">{stats.averageScore.toFixed(1)}</strong>
                <span className="stat-sub">0–100 scale</span>
              </div>
              <div className="panel stat-card">
                <span className="stat-label">Identifiers found in stored data</span>
                <strong className={`stat-val ${stats.piiHitsInStored === 0 ? 'ok' : 'danger'}`}>
                  {stats.piiHitsInStored}
                </strong>
                <span className="stat-sub">Server-side PII scan</span>
              </div>
            </section>

            <div className="saas-two-col">
              <section className="panel" aria-labelledby="split-title">
                <h2 id="split-title">Decision split</h2>
                <div className="split-bar" role="img" aria-label={`Approved ${stats.byDecision.APPROVED}, Refer ${stats.byDecision.REFER}, Declined ${stats.byDecision.DECLINED}`}>
                  {stats.byDecision.APPROVED > 0 && (
                    <span className="seg-approved" style={{ width: `${(stats.byDecision.APPROVED / stats.total) * 100}%` }} />
                  )}
                  {stats.byDecision.REFER > 0 && (
                    <span className="seg-refer" style={{ width: `${(stats.byDecision.REFER / stats.total) * 100}%` }} />
                  )}
                  {stats.byDecision.DECLINED > 0 && (
                    <span className="seg-declined" style={{ width: `${(stats.byDecision.DECLINED / stats.total) * 100}%` }} />
                  )}
                </div>
                <ul className="split-legend">
                  <li><span className="dot dot-approved" /> Approved: <strong>{stats.byDecision.APPROVED}</strong> ({pct(stats.approvalRate)})</li>
                  <li><span className="dot dot-refer" /> Refer: <strong>{stats.byDecision.REFER}</strong> ({pct(stats.referralRate)})</li>
                  <li><span className="dot dot-declined" /> Declined: <strong>{stats.byDecision.DECLINED}</strong> ({pct(stats.declineRate)})</li>
                </ul>
              </section>

              <section className="panel" aria-labelledby="daily-title">
                <h2 id="daily-title">Decisions per day (last 14 days)</h2>
                <div className="day-chart" role="img" aria-label="14-day decision counts">
                  {stats.perDay.map((d) => (
                    <div key={d.date} className="day-col" title={`${d.date}: ${d.count} decisions`}>
                      <span className="day-count">{d.count > 0 ? d.count : ''}</span>
                      <div className="day-track">
                        <span className="day-bar" style={{ height: `${Math.round((d.count / maxDay) * 100)}%` }} />
                      </div>
                      <span className="day-date">{d.date.slice(5)}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="saas-two-col">
              <section className="panel" aria-labelledby="income-title">
                <h2 id="income-title">By income band</h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Income band</th>
                      <th className="num">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedEntries(stats.byIncomeBand).map(([band, count]) => (
                      <tr key={band}>
                        <td><code>{band}</code></td>
                        <td className="num">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="panel" aria-labelledby="region-title">
                <h2 id="region-title">By postal circle (region code)</h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Region code</th>
                      <th className="num">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedEntries(stats.byRegionCode).map(([region, count]) => (
                      <tr key={region}>
                        <td><code>{region}</code></td>
                        <td className="num">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>

            <section className="panel" aria-labelledby="recent-title">
              <h2 id="recent-title">Recent decisions (bands only)</h2>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time (UTC)</th>
                      <th>Source</th>
                      <th>Decision</th>
                      <th className="num">Score</th>
                      <th>Income band</th>
                      <th>FOIR band</th>
                      <th>Region</th>
                      <th>ID checks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recent.map((r) => (
                      <tr key={r.id}>
                        <td>{r.createdAt.slice(0, 19).replace('T', ' ')}</td>
                        <td>
                          <span className={`badge badge-${r.source}`}>
                            {r.source === 'sample' ? 'synthetic sample data' : r.source}
                          </span>
                        </td>
                        <td>
                          <span className={`badge badge-${r.decision.toLowerCase()}`}>{r.decision}</span>
                        </td>
                        <td className="num">{r.score}</td>
                        <td><code>{r.features.incomeBand}</code></td>
                        <td><code>{r.features.postLoanFoirBand}</code></td>
                        <td><code>{r.features.regionCode}</code></td>
                        <td>
                          {r.features.idChecks.aadhaarValid && r.features.idChecks.panValid ? 'pass' : 'fail'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
