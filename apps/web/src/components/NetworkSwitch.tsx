import type { NetworkMode } from '@datashadow/core';

const MODES: { id: NetworkMode; label: string; help: string }[] = [
  { id: 'online', label: 'Online', help: 'The server runs the scorecard, using only the shadow.' },
  { id: 'restricted', label: 'Restricted', help: 'Policy blocks remote computation, so this device runs the scorecard.' },
  { id: 'offline', label: 'Offline', help: 'No connection. The same scorecard runs on this device.' },
];

export function NetworkSwitch({
  mode,
  browserOnline = true,
  onChange,
}: {
  mode: NetworkMode;
  browserOnline?: boolean;
  onChange: (m: NetworkMode) => void;
}) {
  const effectiveMode: NetworkMode = browserOnline ? mode : 'offline';
  const current = MODES.find((m) => m.id === effectiveMode)!;
  return (
    <div className="netswitch">
      <div role="radiogroup" aria-label="Simulated network" className="segmented">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={m.id === effectiveMode}
            className={m.id === effectiveMode ? 'on' : ''}
            disabled={!browserOnline && m.id !== 'offline'}
            onClick={() => onChange(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="net-help">
        {browserOnline ? current.help : 'Browser is offline. Execution is pinned to this device.'}
      </p>
    </div>
  );
}
