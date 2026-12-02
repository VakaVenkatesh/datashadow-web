import { useCallback, useEffect, useState, type FormEvent, type Ref } from 'react';
import { isValidThresholds } from '@datashadow/core';
import {
  createTenantApi,
  fetchHealth,
  fetchTenantStats,
  readStoredAdminToken,
  readStoredApiKey,
  updateTenantConfigApi,
  writeStoredAdminToken,
  writeStoredApiKey,
  type TenantInfo,
} from '../lib/saasApi';

export function SettingsPage({ active, headingRef }: { active: boolean; headingRef?: Ref<HTMLHeadingElement> }) {
  const [demoMode, setDemoMode] = useState(true);
  const [apiKeyInput, setApiKeyInput] = useState(() => readStoredApiKey());
  const [adminToken, setAdminToken] = useState(() => readStoredAdminToken());
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);

  const [approveInput, setApproveInput] = useState('60');
  const [referInput, setReferInput] = useState('40');
  const [configMsg, setConfigMsg] = useState('');
  const [configErr, setConfigErr] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [newName, setNewName] = useState('');
  const [newApprove, setNewApprove] = useState('60');
  const [newRefer, setNewRefer] = useState('40');
  const [createdTenant, setCreatedTenant] = useState<(TenantInfo & { apiKey: string }) | null>(null);
  const [createErr, setCreateErr] = useState('');
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadActiveTenant = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const health = await fetchHealth();
      setDemoMode(health.demoMode);
      const stats = await fetchTenantStats(health.demoMode);
      setTenant(stats.tenant);
      setApproveInput(String(stats.tenant.config.approve));
      setReferInput(String(stats.tenant.config.refer));
    } catch (e) {
      setTenant(null);
      setLoadError(e instanceof Error ? e.message : 'Could not load active tenant.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void loadActiveTenant();
  }, [active, loadActiveTenant]);

  function handleSaveKey(e: FormEvent) {
    e.preventDefault();
    writeStoredApiKey(apiKeyInput);
    void loadActiveTenant();
  }

  function handleClearKey() {
    setApiKeyInput('');
    writeStoredApiKey('');
    void loadActiveTenant();
  }

  function handleAdminTokenChange(val: string) {
    setAdminToken(val);
    writeStoredAdminToken(val);
  }

  async function handleSaveThresholds(e: FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    setConfigMsg('');
    setConfigErr('');
    const approve = Number(approveInput);
    const refer = Number(referInput);
    if (!isValidThresholds({ approve, refer })) {
      setConfigErr('Thresholds must satisfy 0 <= refer < approve <= 100.');
      return;
    }
    if (!adminToken.trim()) {
      setConfigErr('Enter an admin token above to update thresholds.');
      return;
    }
    setSavingConfig(true);
    try {
      const updated = await updateTenantConfigApi(adminToken.trim(), tenant.id, { approve, refer });
      setTenant(updated);
      setConfigMsg('Thresholds saved.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update thresholds.';
      setConfigErr(
        msg === 'not_found'
          ? 'Admin endpoints are disabled (set ADMIN_TOKEN on the server to enable editing).'
          : msg === 'unauthorized'
            ? 'Admin token rejected.'
            : msg,
      );
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleCreateTenant(e: FormEvent) {
    e.preventDefault();
    setCreateErr('');
    setCreatedTenant(null);
    setCopied(false);
    const name = newName.trim();
    if (!name) {
      setCreateErr('Enter a tenant name.');
      return;
    }
    const approve = Number(newApprove);
    const refer = Number(newRefer);
    if (!isValidThresholds({ approve, refer })) {
      setCreateErr('Thresholds must satisfy 0 <= refer < approve <= 100.');
      return;
    }
    if (!adminToken.trim()) {
      setCreateErr('Enter an admin token above to create a tenant.');
      return;
    }
    setCreating(true);
    try {
      const created = await createTenantApi(adminToken.trim(), { name, config: { approve, refer } });
      setCreatedTenant(created);
      setNewName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create tenant.';
      setCreateErr(
        msg === 'not_found'
          ? 'Admin endpoints are disabled (set ADMIN_TOKEN on the server to enable tenant creation).'
          : msg === 'unauthorized'
            ? 'Admin token rejected.'
            : msg,
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyKey() {
    if (!createdTenant) return;
    try {
      await navigator.clipboard.writeText(createdTenant.apiKey);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div hidden={!active}>
      <main className="saas-main">
        <section className="intro">
          <h1 ref={headingRef} tabIndex={-1}>
            Tenant Settings
          </h1>
          <p>
            Configure the active tenant API key for this browser session, adjust scorecard thresholds, or provision new lender tenants.
          </p>
        </section>

        <div className="saas-two-col">
          <section className="panel" aria-labelledby="active-tenant-title">
            <h2 id="active-tenant-title">Active tenant &amp; API key</h2>
            {loading ? (
              <p className="hint">Loading active tenant…</p>
            ) : tenant ? (
              <dl className="kv-list">
                <div>
                  <dt>Tenant</dt>
                  <dd>{tenant.name} (<code>{tenant.id}</code>)</dd>
                </div>
                <div>
                  <dt>Thresholds</dt>
                  <dd>Approve &ge; {tenant.config.approve} · Refer &ge; {tenant.config.refer}</dd>
                </div>
                <div>
                  <dt>Auth source</dt>
                  <dd>{apiKeyInput ? 'Custom key (sessionStorage)' : demoMode ? 'Automatic demo key (rotated on server restart)' : 'None'}</dd>
                </div>
              </dl>
            ) : (
              <p className="error" role="alert">{loadError || 'No active tenant loaded.'}</p>
            )}

            <form className="stack-form" onSubmit={handleSaveKey}>
              <div className="field">
                <label htmlFor="s-apikey">Session API key (optional in demo mode)</label>
                <input
                  id="s-apikey"
                  type="password"
                  autoComplete="off"
                  placeholder={demoMode ? 'Leave blank to use the automatic demo key' : 'dsk_...'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
                <p className="hint">Stored in browser sessionStorage only for this tab session.</p>
              </div>
              <div className="toolbar-actions">
                <button type="submit" className="primary">Use API key</button>
                {apiKeyInput && (
                  <button type="button" className="secondary" onClick={handleClearKey}>
                    Revert to demo key
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel" aria-labelledby="thresholds-title">
            <h2 id="thresholds-title">Scorecard thresholds</h2>
            <p className="hint">Requires the server <code>ADMIN_TOKEN</code> (passed as <code>X-Admin-Token</code>).</p>
            <div className="field" style={{ marginTop: '12px' }}>
              <label htmlFor="s-admin-token">Admin token</label>
              <input
                id="s-admin-token"
                type="password"
                autoComplete="off"
                placeholder="Enter ADMIN_TOKEN to edit thresholds or create tenants"
                value={adminToken}
                onChange={(e) => handleAdminTokenChange(e.target.value)}
              />
            </div>

            <form className="stack-form" onSubmit={handleSaveThresholds}>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="s-approve">Approve (&ge;)</label>
                  <input
                    id="s-approve"
                    type="number"
                    min={1}
                    max={100}
                    value={approveInput}
                    onChange={(e) => setApproveInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="s-refer">Refer (&ge;)</label>
                  <input
                    id="s-refer"
                    type="number"
                    min={0}
                    max={99}
                    value={referInput}
                    onChange={(e) => setReferInput(e.target.value)}
                  />
                </div>
              </div>
              {configErr && <p className="error" role="alert">{configErr}</p>}
              {configMsg && <p className="ok-msg" role="status">{configMsg}</p>}
              <button type="submit" className="primary" disabled={savingConfig || !tenant || !adminToken.trim()}>
                {savingConfig ? 'Saving…' : 'Save thresholds'}
              </button>
            </form>
          </section>
        </div>

        <section className="panel" aria-labelledby="create-tenant-title">
          <h2 id="create-tenant-title">Create a new tenant</h2>
          <p className="section-lede">
            API keys are stored on the server as SHA-256 hashes only and cannot be recovered after creation.
          </p>
          <form className="stack-form" onSubmit={handleCreateTenant}>
            <div className="grid2">
              <div className="field">
                <label htmlFor="t-name">Tenant name</label>
                <input
                  id="t-name"
                  type="text"
                  maxLength={80}
                  placeholder="e.g. Horizon Microfinance"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="t-approve">Approve (&ge;)</label>
                  <input
                    id="t-approve"
                    type="number"
                    min={1}
                    max={100}
                    value={newApprove}
                    onChange={(e) => setNewApprove(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="t-refer">Refer (&ge;)</label>
                  <input
                    id="t-refer"
                    type="number"
                    min={0}
                    max={99}
                    value={newRefer}
                    onChange={(e) => setNewRefer(e.target.value)}
                  />
                </div>
              </div>
            </div>
            {createErr && <p className="error" role="alert">{createErr}</p>}
            <button type="submit" className="primary" disabled={creating || !adminToken.trim()}>
              {creating ? 'Creating…' : 'Create tenant'}
            </button>
          </form>

          {createdTenant && (
            <div className="key-reveal" role="status">
              <p>
                Created <strong>{createdTenant.name}</strong> (<code>{createdTenant.id}</code>). Copy this key now — it is stored hashed and will not be shown again:
              </p>
              <pre className="json">{createdTenant.apiKey}</pre>
              <div className="toolbar-actions">
                <button type="button" className="secondary" onClick={() => void handleCopyKey()}>
                  {copied ? 'Copied' : 'Copy key'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setApiKeyInput(createdTenant.apiKey);
                    writeStoredApiKey(createdTenant.apiKey);
                    void loadActiveTenant();
                  }}
                >
                  Use this key in session
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
