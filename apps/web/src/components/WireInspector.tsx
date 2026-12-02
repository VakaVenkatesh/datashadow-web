import type { Outcome } from '../lib/engine';

export function WireInspector({ outcome }: { outcome: Outcome }) {
  const { wireBody, audit, disclosure, anonymity, coarsened } = outcome;
  const pretty = wireBody ? JSON.stringify(JSON.parse(wireBody), null, 2) : null;
  return (
    <section className="wire" aria-labelledby="wire-title">
      <h2 id="wire-title">Network inspector</h2>
      {pretty ? (
        <>
          <p className="section-lede">
            This is the complete request body sent to <code>/api/score/shadow</code> ({disclosure.bytesSent} bytes). Of the{' '}
            {disclosure.fieldsTyped} fields you filled in, {disclosure.fieldsWithheld} were withheld entirely,{' '}
            {disclosure.fieldsDerived} were reduced to a band or a check, and{' '}
            {disclosure.fieldsTyped - disclosure.fieldsWithheld - disclosure.fieldsDerived} plain categories were sent as chosen.
          </p>
          <pre className="json" tabIndex={0} aria-label="Request body">
            {pretty}
          </pre>
        </>
      ) : (
        <p className="empty">
          Nothing was sent. In restricted or offline mode the scorecard runs on this device, so the request log is empty.
        </p>
      )}
      <h3>Anonymity-set check (synthetic cohort)</h3>
      <p className="section-lede">
        <strong>{anonymity.effectiveMatches}</strong> of {anonymity.cohortSize.toLocaleString()} synthetic applicants share this exact combination of income, age, region, employment type, and tenure bands.
        {coarsened
          ? ` Postal circle was automatically suppressed to "00" because the regional match count was below ${anonymity.kMin} (${anonymity.exactMatches} -> ${anonymity.coarsenedMatches} matches), with zero score change.`
          : anonymity.isSmallSet
            ? ` Fewer than ${anonymity.kMin} synthetic applicants match this profile; consider suppressing the region code.`
            : ' Measured on a synthetic cohort; external datasets can still narrow individuals.'}
      </p>
      <h3>Payload firewall</h3>
      <p className="section-lede">Runs in this browser before any request. If a check fails, the send is blocked and the scorecard runs on this device instead.</p>
      <ul className="checks">
        {audit.checks.map((c) => (
          <li key={c.name} className={c.ok ? 'pass' : 'fail'}>
            <span className="check-state">{c.ok ? 'Passed' : 'Failed'}</span>
            {c.name}
            {c.detail ? ` (${c.detail})` : ''}
          </li>
        ))}
      </ul>
    </section>
  );
}
