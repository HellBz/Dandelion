import { useCallback, useEffect, useState } from 'react';
import type { AppSettings, ServerStatus } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, ErrorBox, Spinner } from '../components';
import { LANGUAGE_CODES, LANGUAGE_NATIVE_NAMES, staticT as t, useI18n } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Umschalter im Switch-Stil */
function Toggle(props: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label: string }) {
  const { t, tp, locale } = useI18n();
  return (
    <button
      type="button"
      className={`toggle${props.checked ? ' on' : ''}`}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

function ServerStatusBadge(props: { status: { running: boolean; port: number; error?: string }; enabled: boolean }) {
  const { t, tp, locale } = useI18n();
  const { status, enabled } = props;
  if (!enabled) return <Badge>{t('common.disabled')}</Badge>;
  if (status.error) return <Badge color="red">{status.error}</Badge>;
  if (status.running) return <Badge color="green">{t('settings.server.running', { port: status.port })}</Badge>;
  return <Badge color="amber">{t('settings.server.starting')}</Badge>;
}

/** Port-Eingabefeld: speichert bei Enter/Blur, validiert den Bereich */
function PortField(props: {
  label: string;
  value: number;
  onSave: (port: number) => Promise<void>;
}) {
  const { t, tp, locale } = useI18n();
  const [text, setText] = useState(String(props.value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText(String(props.value));
  }, [props.value]);

  const commit = async () => {
    const port = Number(text);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setError(t('settings.port.invalid'));
      setText(String(props.value));
      return;
    }
    setError(null);
    if (port !== props.value) await props.onSave(port);
  };

  return (
    <div className="settings-port">
      <label className="settings-port-label">{props.label}</label>
      <input
        className="input settings-port-input"
        type="number"
        min={1024}
        max={65535}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void commit();
        }}
      />
      {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
    </div>
  );
}

export function SettingsView({ nav: _nav }: ViewProps) {
  const { t, tp, locale, language, setLanguage } = useI18n();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, status] = await Promise.all([
        window.multifile.getSettings(),
        window.multifile.getServerStatus(),
      ]);
      setSettings(s);
      setServerStatus(status);
      setError(null);
    } catch (err) {
      setError(t('errors.settingsLoad', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (patch: Partial<AppSettings>) => {
    if (saving) return;
    setSaving(true);
    try {
      const updated = await window.multifile.updateSettings(patch);
      setSettings(updated);
      // Server laufen live los oder stoppen — Status kurz danach neu lesen
      window.setTimeout(() => {
        void window.multifile.getServerStatus().then(setServerStatus).catch(() => undefined);
      }, 400);
    } catch (err) {
      setError(t('errors.settingSave', { error: errorMessage(err) }));
    } finally {
      setSaving(false);
    }
  };

  const copyKey = async () => {
    if (!settings?.apiKey) return;
    try {
      await navigator.clipboard.writeText(settings.apiKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError(t('errors.apiKeyCopy'));
    }
  };

  const regenerate = async () => {
    setConfirmRegenerate(false);
    try {
      const updated = await window.multifile.regenerateApiKey();
      setSettings(updated);
    } catch (err) {
      setError(t('errors.apiKeyRegenerate', { error: errorMessage(err) }));
    }
  };

  if (loading || !settings) {
    return (
      <div className="flex-center" style={{ justifyContent: 'center', padding: 60 }}>
        <Spinner />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.settings')}</div>
          <div className="page-subtitle">
            {t('settings.subtitle')}</div>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}


      {/* -------------------------------------------------- Sprache */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.language.title')}</div>
            <div className="card-meta">{t('settings.language.subtitle')}</div>
          </div>
        </div>
        <div className="mt-16">
          <div className="field" style={{ maxWidth: 360 }}>
            <label>{t('settings.language.label')}</label>
            <select
              className="select"
              value={language}
              onChange={(event) => setLanguage(event.target.value as typeof language)}
            >
              {LANGUAGE_CODES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_NATIVE_NAMES[code]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* -------------------------------------------------- Lokale API */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.api.title')}</div>
            <div className="card-meta">
              {t('settings.api.subtitle')}
            </div>
          </div>
          <div className="flex-center gap-8">
            {serverStatus && <ServerStatusBadge status={serverStatus.api} enabled={settings.apiEnabled} />}
            <Toggle
              label={t('settings.api.enable')}
              checked={settings.apiEnabled}
              disabled={saving}
              onChange={(on) => void apply({ apiEnabled: on })}
            />
          </div>
        </div>

        {settings.apiEnabled && (
          <div className="mt-16">
            <div className="form-row">
              <PortField
                label={t('settings.api.port')}
                value={settings.apiPort}
                onSave={(apiPort) => apply({ apiPort })}
              />
              <div className="field grow">
                <label>{t('settings.api.key')}</label>
                <div className="flex gap-8">
                  <input className="input mono grow" readOnly value={settings.apiKey} onFocus={(e) => e.target.select()} />
                  <button type="button" className="btn small" onClick={() => void copyKey()}>
                    {copied ? t('settings.api.copied') : t('settings.api.copy')}
                  </button>
                  <button type="button" className="btn small ghost" onClick={() => setConfirmRegenerate(true)}>
                    {t('settings.api.regenerate')}</button>
                </div>
                <div className="hint">
                  {t('settings.api.keyHint')}
                </div>
              </div>
            </div>

            <div className="settings-endpoints">
              <div className="settings-endpoints-title">{t('settings.api.endpoints')}</div>
              <div className="mono faint">
                GET&nbsp;&nbsp;/api/status — Serverinfo<br />
                GET&nbsp;&nbsp;/api/sites · /api/datasets · /api/forms — Listen<br />
                POST /api/publish — Body: {'{ "datasetId": "…", "siteIds": ["…"] }'}<br />
                GET&nbsp;&nbsp;/api/runs · /api/runs/&lt;id&gt; — Status + Ergebnis-URLs
              </div>
              <div className="hint mt-8">
                {t('settings.api.example')}<span className="mono">
                  curl -H &quot;x-api-key: {settings.apiKey.slice(0, 8)}…&quot; http://127.0.0.1:{settings.apiPort}/api/sites
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* -------------------------------------------------- MCP-Server */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.mcp.title')}</div>
            <div className="card-meta">
              {t('settings.mcp.subtitle')}</div>
          </div>
          <div className="flex-center gap-8">
            {serverStatus && <ServerStatusBadge status={serverStatus.mcp} enabled={settings.mcpEnabled} />}
            <Toggle
              label={t('settings.mcp.enable')}
              checked={settings.mcpEnabled}
              disabled={saving}
              onChange={(on) => void apply({ mcpEnabled: on })}
            />
          </div>
        </div>

        {settings.mcpEnabled && (
          <div className="mt-16">
            <div className="form-row">
              <PortField
                label={t('settings.mcp.port')}
                value={settings.mcpPort}
                onSave={(mcpPort) => apply({ mcpPort })}
              />
              <div className="field grow">
                <label>{t('settings.mcp.tools')}</label>
                <div className="mono faint">
                  publish_model · list_sites · list_datasets · get_run_status
                </div>
              </div>
            </div>

            <div className="settings-endpoints">
              <div className="settings-endpoints-title">{t('settings.mcp.clientExample')}</div>
              <pre className="settings-code">{`{
  "mcpServers": {
    "multifile": {
      "type": "http",
      "url": "http://127.0.0.1:${settings.mcpPort}/mcp",
      "headers": { "x-api-key": "${settings.apiKey}" }
    }
  }
}`}</pre>
              <div className="hint mt-8">
                {t('settings.mcp.keyHint')}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* -------------------------------------------------- Browser-Ausführung */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.headless.title')}</div>
            <div className="card-meta">
              {t('settings.headless.subtitle')}</div>
          </div>
          <Toggle
            label={t('settings.headless.enable')}
            checked={settings.headless}
            disabled={saving}
            onChange={(on) => void apply({ headless: on })}
          />
        </div>
        {settings.headless && (
          <div className="card-meta mt-8">
            <strong>{t('settings.headless.notesTitle')}</strong> {t('settings.headless.notes')}</div>
        )}
      </div>

      {confirmRegenerate && (
        <ConfirmDialog
          title={t('confirm.regenerateApiKey.title')}
          message={t('confirm.regenerateApiKey.message')}
          confirmLabel={t('settings.api.regenerate')}
          danger
          onConfirm={() => void regenerate()}
          onCancel={() => setConfirmRegenerate(false)}
        />
      )}
    </div>
  );
}
