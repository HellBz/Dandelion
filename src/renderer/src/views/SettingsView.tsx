import { useCallback, useEffect, useState } from 'react';
import type { AppSettings, ServerStatus } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, ErrorBox, Spinner } from '../components';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Umschalter im Switch-Stil */
function Toggle(props: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label: string }) {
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
  const { status, enabled } = props;
  if (!enabled) return <Badge>deaktiviert</Badge>;
  if (status.error) return <Badge color="red">{status.error}</Badge>;
  if (status.running) return <Badge color="green">läuft auf Port {status.port}</Badge>;
  return <Badge color="amber">wird gestartet…</Badge>;
}

/** Port-Eingabefeld: speichert bei Enter/Blur, validiert den Bereich */
function PortField(props: {
  label: string;
  value: number;
  onSave: (port: number) => Promise<void>;
}) {
  const [text, setText] = useState(String(props.value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText(String(props.value));
  }, [props.value]);

  const commit = async () => {
    const port = Number(text);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setError('Port muss zwischen 1024 und 65535 liegen.');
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
      setError(`Einstellungen konnten nicht geladen werden: ${errorMessage(err)}`);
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
      setError(`Einstellung konnte nicht gespeichert werden: ${errorMessage(err)}`);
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
      setError('Der Schlüssel konnte nicht in die Zwischenablage kopiert werden.');
    }
  };

  const regenerate = async () => {
    setConfirmRegenerate(false);
    try {
      const updated = await window.multifile.regenerateApiKey();
      setSettings(updated);
    } catch (err) {
      setError(`Schlüssel konnte nicht erneuert werden: ${errorMessage(err)}`);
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
          <div className="page-title">Einstellungen</div>
          <div className="page-subtitle">
            Lokale Schnittstellen für externe Werkzeuge und KI-Assistenten sowie die Browser-Ausführung.
            Änderungen werden sofort gespeichert und ohne Neustart angewendet.
          </div>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {/* -------------------------------------------------- Lokale API */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Lokale API (HTTP)</div>
            <div className="card-meta">
              REST-Schnittstelle auf <span className="mono">127.0.0.1</span> für externe Programme,
              Skripte und Automationen — nur von diesem Rechner erreichbar.
            </div>
          </div>
          <div className="flex-center gap-8">
            {serverStatus && <ServerStatusBadge status={serverStatus.api} enabled={settings.apiEnabled} />}
            <Toggle
              label="Lokale API aktivieren"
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
                label="API-Port"
                value={settings.apiPort}
                onSave={(apiPort) => apply({ apiPort })}
              />
              <div className="field grow">
                <label>API-Schlüssel</label>
                <div className="flex gap-8">
                  <input className="input mono grow" readOnly value={settings.apiKey} onFocus={(e) => e.target.select()} />
                  <button type="button" className="btn small" onClick={() => void copyKey()}>
                    {copied ? '✓ Kopiert' : 'Kopieren'}
                  </button>
                  <button type="button" className="btn small ghost" onClick={() => setConfirmRegenerate(true)}>
                    Neu generieren
                  </button>
                </div>
                <div className="hint">
                  Wird als Header <span className="mono">x-api-key</span> bei jeder Anfrage verlangt.
                </div>
              </div>
            </div>

            <div className="settings-endpoints">
              <div className="settings-endpoints-title">Endpunkte</div>
              <div className="mono faint">
                GET&nbsp;&nbsp;/api/status — Serverinfo<br />
                GET&nbsp;&nbsp;/api/sites · /api/datasets · /api/forms — Listen<br />
                POST /api/publish — Body: {'{ "datasetId": "…", "siteIds": ["…"] }'}<br />
                GET&nbsp;&nbsp;/api/runs · /api/runs/&lt;id&gt; — Status + Ergebnis-URLs
              </div>
              <div className="hint mt-8">
                Beispiel: <span className="mono">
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
            <div className="card-title">MCP-Server</div>
            <div className="card-meta">
              Direkte Anbindung für KI-Assistenten (Model Context Protocol, JSON-RPC über HTTP).
              Damit kann eine KI z. B. „veröffentliche Modell X auf Seite Y“ ausführen.
            </div>
          </div>
          <div className="flex-center gap-8">
            {serverStatus && <ServerStatusBadge status={serverStatus.mcp} enabled={settings.mcpEnabled} />}
            <Toggle
              label="MCP-Server aktivieren"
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
                label="MCP-Port"
                value={settings.mcpPort}
                onSave={(mcpPort) => apply({ mcpPort })}
              />
              <div className="field grow">
                <label>Werkzeuge</label>
                <div className="mono faint">
                  publish_model · list_sites · list_datasets · get_run_status
                </div>
              </div>
            </div>

            <div className="settings-endpoints">
              <div className="settings-endpoints-title">Eintrag im MCP-Client (Beispiel)</div>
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
                Derselbe Schlüssel wie bei der API — alternativ als <span className="mono">Authorization: Bearer …</span>.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* -------------------------------------------------- Browser-Ausführung */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Browser im Hintergrund ausführen (unsichtbar)</div>
            <div className="card-meta">
              Veröffentlichungs-Läufe starten Chrome ohne sichtbares Fenster (headless).
              Logins, Uploads und Sessions funktionieren weiterhin — dasselbe Profil, nur unsichtbar.
            </div>
          </div>
          <Toggle
            label="Browser im Hintergrund ausführen"
            checked={settings.headless}
            disabled={saving}
            onChange={(on) => void apply({ headless: on })}
          />
        </div>
        {settings.headless && (
          <div className="card-meta mt-8">
            <strong>Hinweise:</strong> Der unsichtbare Modus greift nur, wenn der Browser der Seite nicht
            bereits geöffnet ist. Login öffnen, Aufzeichnen und der Element-Picker nutzen weiterhin den
            sichtbaren Browser. Pausen-Bestätigungen und Eingabeaufforderungen erscheinen wie gehabt in
            der App — bei Captcha oder Kontrollbedarf empfiehlt sich, den Modus kurz zu deaktivieren.
          </div>
        )}
      </div>

      {confirmRegenerate && (
        <ConfirmDialog
          title="API-Schlüssel neu generieren?"
          message="Der bisherige Schlüssel verliert sofort seine Gültigkeit. Alle Integrationen (Skripte, MCP-Clients) müssen den neuen Schlüssel eingetragen bekommen."
          confirmLabel="Neu generieren"
          danger
          onConfirm={() => void regenerate()}
          onCancel={() => setConfirmRegenerate(false)}
        />
      )}
    </div>
  );
}
