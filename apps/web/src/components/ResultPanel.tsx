import type { Outcome } from '../lib/engine';

const DECISION_COPY = {
  APPROVED: { title: 'Eligible', cls: 'approved' },
  REFER: { title: 'Needs manual review', cls: 'refer' },
  DECLINED: { title: 'Not eligible', cls: 'declined' },
} as const;

export function ResultPanel({ outcome, stale }: { outcome: Outcome; stale: boolean }) {
  const d = DECISION_COPY[outcome.result.decision];
  return (
    <section className={`result ${d.cls}`} aria-labelledby="result-title" aria-live="polite">
      <h2 id="result-title">Decision</h2>
      {stale && <p className="stale">You changed the form after this result. Check eligibility again to refresh it.</p>}
      <p className="verdict">
        <span className="verdict-title">{d.title}</span>
        <span className="verdict-score">
          Score {outcome.result.score} of 100
        </span>
      </p>
      <p className="where-line">
        {outcome.executedOn === 'server' ? 'Scored on the server from the shadow alone.' : 'Scored on this device. No request was sent.'}
      </p>
      {outcome.fellBack && <p className="notice">{outcome.fellBack}</p>}
      {outcome.receipt && (
        <p className="receipt">
          Decision {outcome.receipt.decisionId}.{' '}
          {outcome.receiptVerified
            ? 'The server’s receipt hash matches the shadow this browser sent.'
            : 'The server’s receipt hash does not match what was sent. Do not trust this result.'}
        </p>
      )}
      <h3>Reconstructed locally for {outcome.reconstructed.applicantName}</h3>
      <p className="reconstructed-summary">{outcome.reconstructed.summary}</p>
      {outcome.reconstructed.idDiagnostic && <p className="notice">{outcome.reconstructed.idDiagnostic}</p>}
      <h3>Main reasons</h3>
      <ul className="reasons">
        {outcome.result.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <details>
        <summary>Full score breakdown (server view vs. local reconstruction)</summary>
        <table className="breakdown">
          <thead>
            <tr>
              <th>What the server saw</th>
              <th>Reconstructed on this device</th>
              <th className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Starting score</td>
              <td>Baseline constant</td>
              <td className="num">30</td>
            </tr>
            {outcome.reconstructed.factors.map((f) => (
              <tr key={f.factor}>
                <td>{f.serverSaw}</td>
                <td>{f.localContext}</td>
                <td className={`num ${f.points < 0 ? 'neg' : f.points > 0 ? 'pos' : ''}`}>
                  {f.points > 0 ? '+' : ''}
                  {f.points}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
