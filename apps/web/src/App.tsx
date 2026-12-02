import { useEffect, useRef, useState } from 'react';
import { DashboardPage } from './pages/DashboardPage';
import { IntegratePage } from './pages/IntegratePage';
import { SettingsPage } from './pages/SettingsPage';
import { WorkingPage } from './pages/WorkingPage';

export type RouteId = 'working' | 'dashboard' | 'integrate' | 'settings';

const ROUTES: { id: RouteId; label: string; href: string; title: string }[] = [
  { id: 'working', label: 'Working', href: '#/working', title: 'DataShadow — Working Demo' },
  { id: 'dashboard', label: 'Dashboard', href: '#/dashboard', title: 'DataShadow — Lender Dashboard' },
  { id: 'integrate', label: 'Integrate', href: '#/integrate', title: 'DataShadow — Integrate' },
  { id: 'settings', label: 'Settings', href: '#/settings', title: 'DataShadow — Tenant Settings' },
];

function routeFromHash(hash: string): RouteId {
  const clean = hash.replace(/^#\/?/, '').split('?')[0]?.toLowerCase();
  if (clean === 'dashboard' || clean === 'integrate' || clean === 'settings') return clean;
  return 'working';
}

export function App() {
  const [route, setRoute] = useState<RouteId>(() => routeFromHash(window.location.hash));
  const [refreshSignal, setRefreshSignal] = useState(0);
  const globalBarRef = useRef<HTMLElement>(null);
  const workingHeadingRef = useRef<HTMLHeadingElement>(null);
  const dashboardHeadingRef = useRef<HTMLHeadingElement>(null);
  const integrateHeadingRef = useRef<HTMLHeadingElement>(null);
  const settingsHeadingRef = useRef<HTMLHeadingElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/working');
    }
    const onHash = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const entry = ROUTES.find((r) => r.id === route) ?? ROUTES[0]!;
    document.title = entry.title;
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const targets: Record<RouteId, React.RefObject<HTMLHeadingElement>> = {
      working: workingHeadingRef,
      dashboard: dashboardHeadingRef,
      integrate: integrateHeadingRef,
      settings: settingsHeadingRef,
    };
    requestAnimationFrame(() => {
      targets[route].current?.focus();
    });
  }, [route]);

  useEffect(() => {
    const el = globalBarRef.current;
    if (!el) return;
    const sync = () => {
      document.documentElement.style.setProperty('--global-bar-h', `${el.offsetHeight}px`);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(sync);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <>
      <header className="global-top" ref={globalBarRef}>
        <div className="global-top-inner">
          <div className="brand">
            <span className="mark" aria-hidden="true" />
            <span className="brand-name">DataShadow</span>
          </div>
          <nav className="main-nav" aria-label="Main">
            {ROUTES.map((r) => (
              <a
                key={r.id}
                href={r.href}
                aria-current={route === r.id ? 'page' : undefined}
              >
                {r.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <WorkingPage
        active={route === 'working'}
        headingRef={workingHeadingRef}
        onDecisionRecorded={() => setRefreshSignal((n) => n + 1)}
      />
      <DashboardPage
        active={route === 'dashboard'}
        headingRef={dashboardHeadingRef}
        refreshSignal={refreshSignal}
      />
      <IntegratePage
        active={route === 'integrate'}
        headingRef={integrateHeadingRef}
        onDecisionRecorded={() => setRefreshSignal((n) => n + 1)}
      />
      <SettingsPage active={route === 'settings'} headingRef={settingsHeadingRef} />
    </>
  );
}
