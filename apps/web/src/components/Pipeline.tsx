import type { ComputationStep } from '@datashadow/core';

export function Pipeline({ plan, caption }: { plan: ComputationStep[]; caption: string }) {
  return (
    <section className="pipeline" aria-labelledby="pipeline-title">
      <h2 id="pipeline-title">Where each step runs</h2>
      <p className="section-lede">{caption}</p>
      <ol>
        {plan.map((s) => (
          <li key={s.id} className={s.where === 'REMOTE' ? 'remote' : 'local'}>
            <span className="step-label">{s.label}</span>
            <span className="where">{s.where === 'REMOTE' ? 'Server' : 'This device'}</span>
            <span className="why">{s.reason}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
