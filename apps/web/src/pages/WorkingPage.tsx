import { useEffect, useMemo, useRef, useState, type Ref } from 'react';
import {
  ProfileError,
  assessAnonymity,
  buildFeatures,
  coarsenFeatures,
  planExecution,
  validateProfile,
  type NetworkMode,
  type RawProfile,
} from '@datashadow/core';
import { ApplicationForm } from '../components/ApplicationForm';
import { BreachSimulator } from '../components/BreachSimulator';
import { Ledger } from '../components/Ledger';
import { NetworkSwitch } from '../components/NetworkSwitch';
import { Pipeline } from '../components/Pipeline';
import { ResultPanel } from '../components/ResultPanel';
import { WireInspector } from '../components/WireInspector';
import { runBreachDemo } from '../lib/breach';
import { runApplication, type BreachDump, type Outcome } from '../lib/engine';
import { buildLedger } from '../lib/ledger';
import { PERSONAS } from '../lib/personas';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const keyOf = (p: RawProfile, m: NetworkMode, c: boolean) => JSON.stringify(p) + '|' + m + '|' + String(c);
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface WorkingPageProps {
  active: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  onDecisionRecorded?: () => void;
}

export function WorkingPage({ active, headingRef, onDecisionRecorded }: WorkingPageProps) {
  const [profile, setProfile] = useState<RawProfile>(PERSONAS[0]!.profile);
  const [mode, setMode] = useState<NetworkMode>('online');
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [autoCoarsen, setAutoCoarsen] = useState(true);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [ranWith, setRanWith] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dump, setDump] = useState<BreachDump | null>(null);
  const [breachBusy, setBreachBusy] = useState(false);
  const [breachError, setBreachError] = useState('');
  const [caption, setCaption] = useState('');
  const [walking, setWalking] = useState(false);
  const walkToken = useRef(0);
  const subBarRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const breachRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const up = () => setBrowserOnline(true);
    const down = () => setBrowserOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Stop any running walkthrough when navigating away from the Working page.
  useEffect(() => {
    if (!active && walking) {
      walkToken.current++;
      setWalking(false);
      setCaption('');
    }
  }, [active, walking]);

  // Keep the ledger sticky offset aligned underneath both sticky bars.
  useEffect(() => {
    const el = subBarRef.current;
    if (!el || !active) return;
    const sync = () => {
      document.documentElement.style.setProperty('--sub-bar-h', `${el.offsetHeight}px`);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(sync);
    obs.observe(el);
    return () => obs.disconnect();
  }, [active, caption]);

  const effectiveMode: NetworkMode = browserOnline ? mode : 'offline';
  const errors = useMemo(() => (showErrors ? validateProfile(profile) : {}), [showErrors, profile]);
  const ledger = useMemo(() => buildLedger(profile), [profile]);
  const liveAnonymity = useMemo(() => {
    if (Object.keys(validateProfile(profile)).length > 0) return null;
    const base = buildFeatures(profile);
    const pre = assessAnonymity(base);
    return autoCoarsen && pre.isSmallSet ? assessAnonymity(coarsenFeatures(base)) : pre;
  }, [profile, autoCoarsen]);
  const stale = !!outcome && ranWith !== keyOf(profile, effectiveMode, autoCoarsen);
  const plan = outcome && !stale ? outcome.plan : planExecution({ mode: effectiveMode });
  const planCaption =
    outcome && !stale
      ? outcome.executedOn === 'server'
        ? 'Everything that touches your raw data ran here. Only the scorecard ran remotely.'
        : 'The whole flow ran on this device, including the scorecard.'
      : 'Preview for the selected network. Run a check to see it execute.';

  const scrollTo = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });

  async function apply(p: RawProfile, m: NetworkMode, coarsen = autoCoarsen): Promise<Outcome | null> {
    setBusy(true);
    setError('');
    try {
      const o = await runApplication(p, m, undefined, { autoCoarsen: coarsen });
      setOutcome(o);
      setRanWith(keyOf(p, m, coarsen));
      if (o.executedOn === 'server') onDecisionRecorded?.();
      return o;
    } catch (e) {
      if (e instanceof ProfileError) {
        setShowErrors(true);
        setError('Fix the highlighted fields, then check again.');
      } else {
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    walkToken.current++;
    setWalking(false);
    setCaption('');
    const o = await apply(profile, effectiveMode);
    if (o) setTimeout(() => scrollTo(resultsRef.current), 50);
  }

  async function breach(p: RawProfile, existing: Outcome | null) {
    setBreachBusy(true);
    setBreachError('');
    try {
      const o = existing ?? (await apply(p, 'online'));
      if (!o) return;
      setDump(await runBreachDemo(p, o.payload));
    } catch (e) {
      setBreachError(e instanceof Error ? e.message : 'Could not run the simulation.');
    } finally {
      setBreachBusy(false);
    }
  }

  function loadPersona(id: string) {
    const p = PERSONAS.find((x) => x.id === id);
    if (!p) return;
    setProfile(p.profile);
    setShowErrors(false);
    setError('');
  }

  async function walkthrough() {
    const token = ++walkToken.current;
    const live = () => walkToken.current === token;
    setWalking(true);
    setDump(null);
    setOutcome(null);
    setError('');
    const steps: [string, () => Promise<void>][] = [
      [
        'Meet Meera, a salaried applicant. Everything on the left is typed on her own device.',
        async () => {
          setMode('online');
          setProfile(PERSONAS[0]!.profile);
          setShowErrors(false);
          window.scrollTo({ top: 0 });
          await sleep(3200);
        },
      ],
      [
        'She checks eligibility. Classification, ID checks and banding run in her browser.',
        async () => {
          const o = await apply(PERSONAS[0]!.profile, 'online');
          if (o) scrollTo(resultsRef.current);
          await sleep(3800);
        },
      ],
      [
        'The network inspector shows the whole request. No name, ID, contact detail or exact amount.',
        async () => {
          await sleep(4200);
        },
      ],
      [
        'Now the network is restricted. The same scorecard runs on her device and nothing is sent.',
        async () => {
          setMode('restricted');
          await apply(PERSONAS[0]!.profile, 'restricted');
          await sleep(4200);
        },
      ],
      [
        'Finally, a breach. The traditional database holds her identity. The shadow database holds bands.',
        async () => {
          setBreachBusy(true);
          try {
            const o = await runApplication(PERSONAS[0]!.profile, 'online');
            setDump(await runBreachDemo(PERSONAS[0]!.profile, o.payload));
          } catch (e) {
            setBreachError(e instanceof Error ? e.message : 'Could not run the simulation.');
          } finally {
            setBreachBusy(false);
          }
          scrollTo(breachRef.current);
          await sleep(3500);
        },
      ],
    ];
    for (const [text, run] of steps) {
      if (!live()) return;
      setCaption(text);
      await run();
    }
    if (live()) {
      setCaption('');
      setWalking(false);
    }
  }

  return (
    <div hidden={!active}>
      <div className="top sub-top" ref={subBarRef}>
        <div className="top-inner sub-top-inner">
          <NetworkSwitch mode={mode} browserOnline={browserOnline} onChange={setMode} />
          <button
            type="button"
            className="secondary"
            onClick={
              walking
                ? () => {
                    walkToken.current++;
                    setWalking(false);
                    setCaption('');
                  }
                : walkthrough
            }
          >
            {walking ? 'Stop walkthrough' : 'Play walkthrough'}
          </button>
        </div>
        {caption && (
          <p className="caption" role="status">
            {caption}
          </p>
        )}
      </div>

      <main>
        <section className="intro">
          <h1 ref={headingRef} tabIndex={-1}>
            Check loan eligibility without handing over who you are.
          </h1>
          <p>
            This form is processed in your browser. The server receives a small derived summary, a shadow, and nothing it could use to identify you. Fill in the form and watch the ledger on the right.
          </p>
          <div className="personas" role="group" aria-label="Example applicants">
            <span className="personas-label">Try an example applicant</span>
            {PERSONAS.map((p) => (
              <button key={p.id} type="button" className="chip" onClick={() => loadPersona(p.id)} title={p.blurb}>
                {p.name}
              </button>
            ))}
          </div>
        </section>

        <div className="split">
          <div className="left">
            <ApplicationForm value={profile} errors={errors} busy={busy} onChange={(p) => setProfile(p)} onSubmit={submit} />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
          <aside className="right" aria-label="Live disclosure ledger">
            <Ledger rows={ledger} anonymity={liveAnonymity} autoCoarsen={autoCoarsen} onToggleCoarsen={setAutoCoarsen} />
          </aside>
        </div>

        <div className="results" ref={resultsRef}>
          <Pipeline plan={plan} caption={planCaption} />
          {outcome ? (
            <div className="result-grid">
              <ResultPanel outcome={outcome} stale={stale} />
              <WireInspector outcome={outcome} />
            </div>
          ) : (
            <p className="empty">No result yet. Check eligibility to see the decision and the exact request that was sent.</p>
          )}
        </div>

        <div className="breach-wrap" ref={breachRef}>
          <BreachSimulator dump={dump} busy={breachBusy} error={breachError} onRun={() => breach(profile, outcome && !stale && outcome.executedOn === 'server' ? outcome : null)} />
        </div>
      </main>

      <footer className="foot">
        <p>
          All applicants, names and ID numbers in this demo are fictional. DataShadow minimizes what a server sees; it does not make data anonymous. A band can still narrow a person down when combined with outside information. See the architecture notes for the threat model.
        </p>
      </footer>
    </div>
  );
}
