import { useCallback, useEffect, useState } from 'react';
import type {
  AppSettings,
  AutostartStatus,
  CustomLanguagePackage,
  CustomNotificationSettings,
  NotificationServiceKind,
  NotificationSettings,
  SecretMeta,
  ServerStatus,
  SessionKeysPreview,
  Site,
  SiteLogin,
} from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, ErrorBox, Spinner, Toggle } from '../components';
import { headersToLines, linesToHeaders } from '../headerLines';
import {
  LANGUAGE_CODES,
  TRANSLATION_KEYS,
  currentLocale,
  useI18n,
  type TranslationKey,
  type TranslationParams,
} from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MASTER_KEY_SET = new Set<string>(TRANSLATION_KEYS);
const CUSTOM_CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type LanguageValidation =
  | { ok: true; package: CustomLanguagePackage; unknownKeys: string[] }
  | { ok: false; key: TranslationKey; params?: TranslationParams };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Renderer-seitige Formatprüfung gegen den deutschen Master, bevor Main persistiert. */
function validateLanguagePackageText(text: string): LanguageValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, key: 'settings.language.invalidJson' };
  }
  if (!isRecord(parsed)) return { ok: false, key: 'settings.language.invalidShape' };

  const rawName = parsed.name;
  const rawCode = parsed.code;
  const rawKeys = parsed.keys;
  if (typeof rawName !== 'string' || !rawName.trim() || rawName.trim().length > 100 ||
      typeof rawCode !== 'string' || !rawCode.trim() || !isRecord(rawKeys)) {
    return { ok: false, key: 'settings.language.invalidShape' };
  }

  const code = rawCode.trim().toLowerCase();
  const collidesWithBuiltIn = LANGUAGE_CODES.some((builtIn) => builtIn.toLowerCase() === code);
  if (!CUSTOM_CODE_PATTERN.test(code) || code.length > 64 || collidesWithBuiltIn) {
    return { ok: false, key: 'settings.language.invalidCode', params: { code: rawCode.trim() } };
  }

  const keys: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawKeys)) {
    if (!key || key.length > 160 || typeof value !== 'string') {
      return { ok: false, key: 'settings.language.invalidKeys', params: { key: key || '?' } };
    }
    keys[key] = value;
  }

  const unknownKeys = Object.keys(keys).filter((key) => !MASTER_KEY_SET.has(key));
  if (unknownKeys.length === Object.keys(keys).length) {
    return { ok: false, key: 'settings.language.noKnownKeys' };
  }

  return {
    ok: true,
    package: { name: rawName.trim(), code, keys },
    unknownKeys,
  };
}

function unknownPackageKeys(pack: CustomLanguagePackage): string[] {
  return Object.keys(pack.keys).filter((key) => !MASTER_KEY_SET.has(key));
}

function ServerStatusBadge(props: { status: { running: boolean; port: number; error?: string }; enabled: boolean }) {
  const { t, tp, locale } = useI18n();
  const { status, enabled } = props;
  if (!enabled) return <Badge>{t('common.disabled')}</Badge>;
  if (status.error) return <Badge color="red">{status.error}</Badge>;
  if (status.running) return <Badge color="green">{t('settings.server.running', { port: status.port })}</Badge>;
  return <Badge color="amber">{t('settings.server.starting')}</Badge>;
}

/**
 * Texteingabe für Einstellungen: speichert bei Enter/Blur.
 * password=true maskiert den Inhalt (Tokens, Webhook-URLs).
 */
function TextSettingField(props: {
  label: string;
  value: string;
  onSave: (value: string) => Promise<void>;
  password?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const [text, setText] = useState(props.value);

  useEffect(() => {
    setText(props.value);
  }, [props.value]);

  const commit = async () => {
    if (text.trim() !== props.value) await props.onSave(text.trim());
  };

  return (
    <div className="field grow">
      <label>{props.label}</label>
      <input
        className="input mono"
        type={props.password ? 'password' : 'text'}
        value={text}
        placeholder={props.placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void commit();
        }}
      />
      {props.hint && <div className="hint">{props.hint}</div>}
    </div>
  );
}

/**
 * Mehrzeilige Texteinstellung: speichert bei Blur (Enter wäre hier ja ein
 * Zeilenumbruch). Für Header-Zeilen und Body-Vorlagen des custom-Kanals.
 */
function TextAreaSettingField(props: {
  label: string;
  value: string;
  onSave: (value: string) => Promise<void>;
  placeholder?: string;
  hint?: string;
  minHeight?: number;
}) {
  const [text, setText] = useState(props.value);

  useEffect(() => {
    setText(props.value);
  }, [props.value]);

  const commit = async () => {
    if (text !== props.value) await props.onSave(text);
  };

  return (
    <div className="field grow">
      <label>{props.label}</label>
      <textarea
        className="textarea mono"
        style={{ minHeight: props.minHeight ?? 72, fontSize: 12 }}
        value={text}
        placeholder={props.placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
      />
      {props.hint && <div className="hint">{props.hint}</div>}
    </div>
  );
}

/**
 * Aufklappbare Platzhalter-Vorschau des custom-Benachrichtigungskanals.
 * Lädt beim Öffnen die Schlüssel des gewählten Login-Profils über den IPC
 * previewSessionKeys — der liefert bewusst nur Schlüsselnamen und maskierte
 * Kurzwerte, niemals vollständige Werte. Klick auf eine Zeile kopiert den
 * Platzhalter in die Zwischenablage. Darunter steht statisch die Referenz
 * der immer verfügbaren run.*-Platzhalter.
 */
function CustomPlaceholderPreview(props: { siteId?: string; loginId?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SessionKeysPreview | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !props.siteId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    window.multifile
      .previewSessionKeys(props.siteId, props.loginId || undefined)
      .then((preview) => {
        if (!cancelled) setData(preview);
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, props.siteId, props.loginId]);

  const copyPlaceholder = async (id: string, placeholder: string) => {
    try {
      await navigator.clipboard.writeText(placeholder);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey((current) => (current === id ? null : current)), 1500);
    } catch {
      // Zwischenablage nicht verfügbar — dann eben ohne Kopie.
    }
  };

  const renderRow = (prefix: 'cookie' | 'localStorage', entry: { key: string; maskedValue: string }) => {
    const id = `${prefix}:${entry.key}`;
    const placeholder = `{{${prefix}.${entry.key}}}`;
    return (
      <div key={id} className="flex-center gap-8" style={{ padding: '2px 0' }}>
        <button
          type="button"
          className="btn ghost small mono"
          style={{ padding: '0 6px', fontSize: 12, minWidth: 220, textAlign: 'left' }}
          title={t('settings.notifications.custom.previewCopyHint')}
          onClick={() => void copyPlaceholder(id, placeholder)}
        >
          {copiedKey === id ? t('settings.notifications.custom.copied') : placeholder}
        </button>
        <span className="faint mono" style={{ fontSize: 12 }}>{entry.maskedValue}</span>
      </div>
    );
  };

  return (
    <div className="mt-8">
      <button type="button" className="btn small ghost" onClick={() => setOpen((current) => !current)}>
        {open ? '▾' : '▸'} {t('settings.notifications.custom.previewTitle')}
      </button>
      {open && (
        <div className="mt-8" style={{ fontSize: 13 }}>
          {props.siteId ? (
            <>
              {loading && (
                <div className="flex-center gap-8 mt-8">
                  <Spinner />
                  <span className="faint">{t('settings.notifications.custom.previewLoading')}</span>
                </div>
              )}
              {!loading && error && (
                <div className="hint" style={{ color: 'var(--red)' }}>
                  {t('settings.notifications.custom.previewError', { error })}
                </div>
              )}
              {!loading && !error && data && (
                <>
                  {data.cookies.length === 0 && data.localStorage.length === 0 ? (
                    <div className="faint">{t('settings.notifications.custom.previewEmpty')}</div>
                  ) : (
                    <>
                      {data.cookies.length > 0 && (
                        <>
                          <div className="faint mt-8 mb-8">
                            <strong>{t('settings.notifications.custom.previewCookies')}</strong> ({data.cookies.length})
                          </div>
                          <div style={{ maxHeight: 160, overflowY: 'auto' }}>
                            {data.cookies.map((entry) => renderRow('cookie', entry))}
                          </div>
                        </>
                      )}
                      {data.localStorage.length > 0 && (
                        <>
                          <div className="faint mt-8 mb-8">
                            <strong>{t('settings.notifications.custom.previewStorage')}</strong> ({data.localStorage.length})
                          </div>
                          <div style={{ maxHeight: 160, overflowY: 'auto' }}>
                            {data.localStorage.map((entry) => renderRow('localStorage', entry))}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          ) : (
            <div className="faint">{t('settings.notifications.custom.previewNoSite')}</div>
          )}

          {/* Statische Referenz der immer verfügbaren Lauf-Platzhalter */}
          <div className="faint mt-8 mb-8">
            <strong>{t('settings.notifications.custom.previewRun')}</strong>
          </div>
          <div className="mono" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
            {'{{run.site}} · {{run.flow}} · {{run.login}} · {{run.status}} · {{run.error}} · {{run.duration}} · {{run.triggeredBy}} · {{env.NAME}} · {{uuid}} · {{unixtime}}'}
          </div>
          <div className="hint mt-8">{t('settings.notifications.custom.runHint')}</div>
        </div>
      )}
    </div>
  );
}

/**
 * Felder des custom-Benachrichtigungskanals: URL, Methode, Header-Zeilen,
 * Body-Vorlage sowie die Profil-Auswahl für cookie./localStorage.-Platzhalter.
 * Textfelder speichern bei Blur, Dropdowns sofort — wie im übrigen Einstellungs-
 * dialog. Beim Seitenwechsel wird der Login zurückgesetzt, weil er zur
 * vorherigen Seite gehörte.
 */
function CustomNotificationFields(props: {
  custom: CustomNotificationSettings;
  disabled?: boolean;
  onSave: (patch: Partial<CustomNotificationSettings>) => Promise<void>;
}) {
  const { t } = useI18n();
  const { custom } = props;
  const [sites, setSites] = useState<Site[]>([]);
  const [logins, setLogins] = useState<SiteLogin[]>([]);

  useEffect(() => {
    let cancelled = false;
    window.multifile
      .listSites()
      .then((list) => {
        if (!cancelled) setSites(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!custom.loginSiteId) {
      setLogins([]);
      return;
    }
    let cancelled = false;
    window.multifile
      .listLogins(custom.loginSiteId)
      .then((list) => {
        if (!cancelled) setLogins(list);
      })
      .catch(() => {
        if (!cancelled) setLogins([]);
      });
    return () => {
      cancelled = true;
    };
  }, [custom.loginSiteId]);

  // Leer-Strings statt undefined beim Löschen: Sie überstehen jede
  // IPC-Serialisierung und werden in Main zu undefined normalisiert.
  const changeSite = async (siteId: string) => {
    // Der Login gehört zur alten Seite — nur zurücksetzen, wenn die Seite
    // wirklich wechselt (ein erneutes Wählen derselben Seite behält ihn).
    if (siteId === (custom.loginSiteId ?? '')) return;
    await props.onSave({ loginSiteId: siteId, loginId: '' });
  };

  return (
    <div>
      <div className="form-row">
        <TextSettingField
          label={t('settings.notifications.custom.url')}
          value={custom.url}
          placeholder="https://example.com/webhook"
          onSave={(url) => props.onSave({ url })}
        />
        <div className="field">
          <label>{t('settings.notifications.custom.method')}</label>
          <select
            className="select"
            value={custom.method}
            disabled={props.disabled}
            onChange={(e) => void props.onSave({ method: e.target.value as 'POST' | 'PUT' })}
          >
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
          </select>
        </div>
      </div>

      <TextAreaSettingField
        label={t('settings.notifications.custom.headers')}
        value={headersToLines(custom.headers)}
        hint={t('settings.notifications.custom.headersHint')}
        placeholder={'x-webhook-token={{cookie.session_token}}\nx-event={{run.status}}'}
        onSave={(text) => {
          const headers = linesToHeaders(text);
          return props.onSave({ headers: Object.keys(headers).length > 0 ? headers : {} });
        }}
      />

      <TextAreaSettingField
        label={t('settings.notifications.custom.body')}
        value={custom.bodyTemplate ?? ''}
        hint={t('settings.notifications.custom.bodyHint')}
        placeholder={'{"text": "{{run.site}}: {{run.status}}", "ts": {{unixtime}}}'}
        minHeight={88}
        onSave={(bodyTemplate) => props.onSave({ bodyTemplate })}
      />

      <div className="form-row mt-8">
        <div className="field grow">
          <label>{t('settings.notifications.custom.loginSite')}</label>
          <select
            className="select"
            value={custom.loginSiteId ?? ''}
            disabled={props.disabled}
            onChange={(e) => void changeSite(e.target.value)}
          >
            <option value="">{t('settings.notifications.custom.noLoginSite')}</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
            {custom.loginSiteId && !sites.some((site) => site.id === custom.loginSiteId) && (
              <option value={custom.loginSiteId}>{custom.loginSiteId}</option>
            )}
          </select>
        </div>
        <div className="field grow">
          <label>{t('settings.notifications.custom.login')}</label>
          <select
            className="select"
            value={custom.loginId ?? ''}
            disabled={props.disabled || !custom.loginSiteId}
            onChange={(e) => void props.onSave({ loginId: e.target.value })}
          >
            <option value="">{t('settings.notifications.custom.loginAuto')}</option>
            {logins.map((login) => (
              <option key={login.id} value={login.id}>
                {login.name}
              </option>
            ))}
            {custom.loginId && !logins.some((login) => login.id === custom.loginId) && (
              <option value={custom.loginId}>{custom.loginId}</option>
            )}
          </select>
        </div>
      </div>
      <div className="hint">{t('settings.notifications.custom.loginHint')}</div>

      <CustomPlaceholderPreview siteId={custom.loginSiteId} loginId={custom.loginId} />
    </div>
  );
}

/**
 * „Test senden"-Knopf eines Benachrichtigungsdienstes mit direkter
 * Erfolgs-/Fehleranzeige. Fehler kommen bewusst als Klartext aus dem
 * Main-Prozess, damit Konfigurationsfehler sofort sichtbar sind.
 */
function TestNotificationButton(props: { service: NotificationServiceKind }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      await window.multifile.sendTestNotification(props.service);
      setResult({ ok: true });
    } catch (err) {
      setResult({ ok: false, error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex-center gap-8">
      {result && (
        <span className="hint" role="status" style={result.ok ? { color: 'var(--green)' } : { color: 'var(--red)' }}>
          {result.ok
            ? t('settings.notifications.testSuccess')
            : t('settings.notifications.testFailed', { error: result.error ?? '' })}
        </span>
      )}
      <button type="button" className="btn small" disabled={busy} onClick={() => void send()}>
        {busy ? t('settings.notifications.testSending') : t('settings.notifications.testSend')}
      </button>
    </span>
  );
}

/** Ein Dienst-Block innerhalb der Benachrichtigungs-Karte: Titelzeile mit Toggle + Test, darunter die Felder */
function NotificationServiceSection(props: {
  title: string;
  service: NotificationServiceKind;
  enableLabel: string;
  enabled: boolean;
  disabled?: boolean;
  onToggle: (enabled: boolean) => Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <div className="notification-service">
      <div className="flex-center gap-8">
        <strong className="grow">{props.title}</strong>
        <TestNotificationButton service={props.service} />
        <Toggle
          label={props.enableLabel}
          checked={props.enabled}
          disabled={props.disabled}
          onChange={(enabled) => void props.onToggle(enabled)}
        />
      </div>
      {props.enabled && <div className="mt-8">{props.children}</div>}
    </div>
  );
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

/**
 * Karte „Geheimnisse": zentrale Secrets-Verwaltung (write-only wie bei
 * GitHub Secrets). Die Tabelle zeigt nur Namen und Änderungszeitpunkt —
 * Werte verlassen den Main-Prozess niemals in Richtung Oberfläche.
 * Beim Bearbeiten gilt: leeres Wert-Feld = unverändert lassen.
 */
function SecretsCard() {
  const { t } = useI18n();
  const [secrets, setSecrets] = useState<SecretMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ mode: 'new' } | { mode: 'edit'; name: string } | null>(null);
  const [formName, setFormName] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SecretMeta | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.multifile
      .listSecrets()
      .then((list) => {
        if (!cancelled) setSecrets(list);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openNewForm = () => {
    setFormName('');
    setFormValue('');
    setFormError(null);
    setForm({ mode: 'new' });
  };

  const openEditForm = (secret: SecretMeta) => {
    setFormName(secret.name);
    // Das Wert-Feld bleibt bewusst leer: Der bisherige Wert wird weder
    // gelesen noch angezeigt — leer speichern heißt „unverändert lassen".
    setFormValue('');
    setFormError(null);
    setForm({ mode: 'edit', name: secret.name });
  };

  const closeForm = () => {
    setForm(null);
    setFormError(null);
  };

  const saveForm = async () => {
    if (!form || busy) return;
    // Bearbeiten mit leerem Wert = unverändert lassen — gar nicht erst speichern.
    if (form.mode === 'edit' && formValue.length === 0) {
      closeForm();
      return;
    }
    // Namens-/Wert-Validierung übernimmt der Main-Prozess — seine deutschen
    // Fehlertexte werden direkt im Formular angezeigt.
    setBusy(true);
    setFormError(null);
    try {
      const list = await window.multifile.setSecret(formName, formValue);
      setSecrets(list);
      closeForm();
    } catch (err) {
      setFormError(t('errors.secretSave', { error: errorMessage(err) }));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    try {
      const list = await window.multifile.deleteSecret(target.name);
      setSecrets(list);
      // Falls gerade ein Bearbeiten-Formular für diesen Namen offen ist: schließen.
      if (form && form.mode === 'edit' && form.name === target.name) closeForm();
    } catch (err) {
      setError(t('errors.secretDelete', { error: errorMessage(err) }));
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <div className="card-title">{t('settings.secrets.title')}</div>
          <div className="card-meta">{t('settings.secrets.subtitle')}</div>
        </div>
        <button type="button" className="btn small" disabled={busy} onClick={openNewForm}>
          + {t('settings.secrets.new')}
        </button>
      </div>

      {error && (
        <div className="hint mt-8" style={{ color: 'var(--red)' }}>
          {t('errors.secretsLoad', { error })}
          <button type="button" className="btn ghost small" style={{ marginLeft: 8 }} onClick={() => setError(null)}>
            ×
          </button>
        </div>
      )}

      {form && (
        <div className="mt-16" style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <div className="settings-endpoints-title">
            {form.mode === 'new' ? t('settings.secrets.newTitle') : t('settings.secrets.editTitle')}
          </div>
          <div className="form-row mt-8">
            <div className="field grow">
              <label>{t('settings.secrets.name')}</label>
              {form.mode === 'edit' ? (
                <input className="input mono" readOnly value={form.name} aria-readonly />
              ) : (
                <input
                  className="input mono"
                  value={formName}
                  placeholder="MEIN_TOKEN"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setFormName(e.target.value.toUpperCase())}
                />
              )}
              {form.mode === 'new' && <div className="hint">{t('settings.secrets.nameHint')}</div>}
            </div>
            <div className="field grow">
              <label>{t('settings.secrets.value')}</label>
              <input
                className="input mono"
                type="password"
                value={formValue}
                autoComplete="new-password"
                spellCheck={false}
                onChange={(e) => setFormValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveForm();
                }}
              />
              <div className="hint">
                {form.mode === 'edit' ? t('settings.secrets.valueHintEdit') : t('settings.secrets.valueHintNew')}
              </div>
            </div>
          </div>
          {formError && (
            <div className="hint" style={{ color: 'var(--red)' }}>
              {formError}
            </div>
          )}
          <div className="flex gap-8 mt-8">
            <button type="button" className="btn primary small" disabled={busy} onClick={() => void saveForm()}>
              {busy ? t('common.saving') : t('common.save')}
            </button>
            <button type="button" className="btn ghost small" disabled={busy} onClick={closeForm}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {secrets === null ? (
        <div className="flex-center gap-8 mt-16">
          <Spinner />
        </div>
      ) : secrets.length === 0 ? (
        <div className="faint mt-16">{t('settings.secrets.empty')}</div>
      ) : (
        <div className="mt-16">
          <table className="table">
            <thead>
              <tr>
                <th>{t('settings.secrets.name')}</th>
                <th>{t('settings.secrets.updatedAt')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {secrets.map((secret) => (
                <tr key={secret.name}>
                  <td className="mono">
                    <strong>{secret.name}</strong>
                  </td>
                  <td>{new Date(secret.updatedAt).toLocaleString(currentLocale())}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn ghost small" disabled={busy} onClick={() => openEditForm(secret)}>
                      {t('common.edit')}
                    </button>{' '}
                    <button type="button" className="btn small danger" disabled={busy} onClick={() => setDeleteTarget(secret)}>
                      {t('common.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Praxis-Beispiele: Die Verwendung ist nicht offensichtlich (Header,
          Body, URL, expect) — die Beispiele sind bewusst Code und werden
          daher nicht uebersetzt. */}
      <div className="mt-16" style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
        <div className="card-meta mb-8"><strong>{t('settings.secrets.usageTitle')}</strong></div>
        <div className="hint mb-8">{t('settings.secrets.usageIntro')}</div>
        <div className="log-view mb-8" style={{ fontFamily: 'var(--mono)' }}>
          <div className="log-line"># Header — Authorization: Bearer {'{{env.BOT_TOKEN}}'}</div>
          <div className="log-line"># Body — {'{"token": "{{env.BOT_TOKEN}}"}'}</div>
          <div className="log-line"># URL — https://api.beispiel.de/daten?key={'{{env.API_KEY}}'}</div>
          <div className="log-line"># expect — result.token = {'{{env.BOT_TOKEN}}'}</div>
        </div>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title={t('settings.secrets.deleteTitle')}
          message={t('settings.secrets.deleteMessage', { name: deleteTarget.name })}
          confirmLabel={t('common.delete')}
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

export function SettingsView({ nav: _nav }: ViewProps) {
  const {
    t,
    language,
    setLanguage,
    customLanguages,
    languageOptions,
    refreshCustomLanguages,
  } = useI18n();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [autostartStatus, setAutostartStatus] = useState<AutostartStatus | null>(null);
  const [autostartBusy, setAutostartBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [languageNotice, setLanguageNotice] = useState<{ kind: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [deleteLanguagePack, setDeleteLanguagePack] = useState<CustomLanguagePackage | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, status, autostart] = await Promise.all([
        window.multifile.getSettings(),
        window.multifile.getServerStatus(),
        window.multifile.getAutostartStatus(),
      ]);
      setSettings(s);
      setServerStatus(status);
      setAutostartStatus(autostart);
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

  /**
   * Benachrichtigungs-Teiländerung: Der lokale Stand wird um den Patch
   * ergänzt und als vollständiges Objekt geschickt; Main mergt zusätzlich
   * verschachtelt, damit parallele Edits nichts verlieren.
   */
  const applyNotifications = async (patch: Partial<NotificationSettings>) => {
    if (!settings) return;
    await apply({ notifications: { ...settings.notifications, ...patch } });
  };

  const applyNotificationService = async <K extends 'telegram' | 'ntfy' | 'discord' | 'custom'>(
    service: K,
    patch: Partial<NotificationSettings[K]>,
  ) => {
    if (!settings) return;
    await applyNotifications({
      [service]: { ...settings.notifications[service], ...patch },
    } as Partial<NotificationSettings>);
  };

  const changeAutostart = async (enabled: boolean) => {
    if (autostartBusy) return;
    setAutostartBusy(true);
    try {
      const updated = await window.multifile.setAutostartEnabled(enabled);
      setAutostartStatus(updated);
    } catch (err) {
      setError(t('errors.autostartSave', { error: errorMessage(err) }));
    } finally {
      setAutostartBusy(false);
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

  const exportCurrentLanguage = async () => {
    if (languageBusy) return;
    setLanguageBusy(true);
    setLanguageNotice(null);
    try {
      const keys: Record<string, string> = {};
      for (const key of TRANSLATION_KEYS) keys[key] = t(key);
      const currentOption = languageOptions.find((option) => option.code === language);
      const isCustom = customLanguages.some((pack) => pack.code === language);
      const sourceName = currentOption?.name ?? language;
      const pack: CustomLanguagePackage = {
        name: isCustom ? sourceName : t('settings.language.exportedName', { name: sourceName }),
        code: isCustom ? language : `${language.toLowerCase()}-custom`,
        keys,
      };
      const result = await window.multifile.exportLanguagePackage({
        suggestedFileName: `${pack.code}.json`,
        content: JSON.stringify(pack, null, 2),
        title: t('settings.language.export'),
      });
      if (!result.canceled && result.filePath) {
        setLanguageNotice({ kind: 'success', text: t('settings.language.exportSuccess', { file: result.filePath }) });
      }
    } catch (err) {
      setLanguageNotice({ kind: 'error', text: t('settings.language.exportFailed', { error: errorMessage(err) }) });
    } finally {
      setLanguageBusy(false);
    }
  };

  const importLanguagePackage = async () => {
    if (languageBusy) return;
    setLanguageBusy(true);
    setLanguageNotice(null);
    try {
      const picked = await window.multifile.pickLanguagePackageFile(t('settings.language.import'));
      if (picked.canceled) return;
      const validation = validateLanguagePackageText(picked.content ?? '');
      if (!validation.ok) {
        setLanguageNotice({ kind: 'error', text: t(validation.key, validation.params) });
        return;
      }
      const saved = await window.multifile.saveCustomLanguage(validation.package);
      await refreshCustomLanguages();
      setLanguage(saved.code);
      if (validation.unknownKeys.length > 0) {
        setLanguageNotice({
          kind: 'warning',
          text: t('settings.language.importWarningUnknown', { name: saved.name, count: validation.unknownKeys.length }),
        });
      } else {
        setLanguageNotice({ kind: 'success', text: t('settings.language.importSuccess', { name: saved.name }) });
      }
    } catch (err) {
      setLanguageNotice({ kind: 'error', text: t('settings.language.importFailed', { error: errorMessage(err) }) });
    } finally {
      setLanguageBusy(false);
    }
  };

  const deleteCustomLanguage = async () => {
    const pack = deleteLanguagePack;
    setDeleteLanguagePack(null);
    if (!pack) return;
    setLanguageBusy(true);
    setLanguageNotice(null);
    try {
      await window.multifile.deleteCustomLanguage(pack.code);
      if (language === pack.code) setLanguage('de');
      await refreshCustomLanguages();
      setLanguageNotice({ kind: 'success', text: t('settings.language.deleteSuccess', { name: pack.name }) });
    } catch (err) {
      setLanguageNotice({ kind: 'error', text: t('settings.language.importFailed', { error: errorMessage(err) }) });
    } finally {
      setLanguageBusy(false);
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
          <select
            className="select"
            style={{ minWidth: 180 }}
            aria-label={t('settings.language.label')}
            value={language}
            disabled={languageBusy}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {languageOptions.map((option) => (
              <option key={option.code} value={option.code}>
                {option.name}
              </option>
            ))}
            {!languageOptions.some((option) => option.code === language) && (
              <option value={language}>{language}</option>
            )}
          </select>
        </div>

        <div className="flex wrap gap-8 mt-16">
          <button type="button" className="btn" disabled={languageBusy} onClick={() => void exportCurrentLanguage()}>
            {t('settings.language.export')}
          </button>
          <button type="button" className="btn" disabled={languageBusy} onClick={() => void importLanguagePackage()}>
            {t('settings.language.import')}
          </button>
        </div>

        {languageNotice && (
          <div className={`language-notice ${languageNotice.kind}`} role={languageNotice.kind === 'error' ? 'alert' : 'status'}>
            {languageNotice.text}
          </div>
        )}

        <div className="divider" />
        <div className="settings-endpoints-title">{t('settings.language.customTitle')}</div>
        {customLanguages.length === 0 ? (
          <div className="faint mt-8">{t('settings.language.customEmpty')}</div>
        ) : (
          <div className="language-pack-list mt-8">
            {customLanguages.map((pack) => {
              const unknownCount = unknownPackageKeys(pack).length;
              const knownCount = Object.keys(pack.keys).filter((key) => MASTER_KEY_SET.has(key)).length;
              return (
                <div className="language-pack-row" key={pack.code}>
                  <div className="grow">
                    <div className="flex-center wrap gap-8">
                      <strong>{pack.name}</strong>
                      <span className="faint mono">{pack.code}</span>
                      {language === pack.code && <Badge color="blue">{t('common.selected')}</Badge>}
                    </div>
                    <div className="faint mt-8">
                      {t('settings.language.customKeys', { count: knownCount, total: TRANSLATION_KEYS.length })}
                      {unknownCount > 0 && ` · ${t('settings.language.customUnknown', { count: unknownCount })}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn small danger"
                    disabled={languageBusy}
                    onClick={() => setDeleteLanguagePack(pack)}
                  >
                    {t('common.delete')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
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

      {/* -------------------------------------------------- Geheimnisse */}
      <SecretsCard />

      {/* -------------------------------------------------- Benachrichtigungen */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.notifications.title')}</div>
            <div className="card-meta">{t('settings.notifications.subtitle')}</div>
          </div>
        </div>

        {/* Ereignis-Auswahl: wann wird überhaupt benachrichtigt */}
        <div className="flex wrap gap-16 mt-8">
          <span className="flex-center gap-8">
            <Toggle
              label={t('settings.notifications.onFailure')}
              checked={settings.notifications.onFailure}
              disabled={saving}
              onChange={(onFailure) => void applyNotifications({ onFailure })}
            />
            <span>{t('settings.notifications.onFailure')}</span>
          </span>
          <span className="flex-center gap-8">
            <Toggle
              label={t('settings.notifications.onSuccess')}
              checked={settings.notifications.onSuccess}
              disabled={saving}
              onChange={(onSuccess) => void applyNotifications({ onSuccess })}
            />
            <span>{t('settings.notifications.onSuccess')}</span>
          </span>
        </div>

        <div className="divider" />

        <div className="notification-service-list">
          <NotificationServiceSection
            title="Telegram"
            service="telegram"
            enableLabel={t('settings.notifications.telegram.enable')}
            enabled={settings.notifications.telegram.enabled}
            disabled={saving}
            onToggle={(enabled) => applyNotificationService('telegram', { enabled })}
          >
            <div className="form-row">
              <TextSettingField
                label={t('settings.notifications.telegram.botToken')}
                value={settings.notifications.telegram.botToken}
                password
                placeholder="123456:ABC-DEF…"
                onSave={(botToken) => applyNotificationService('telegram', { botToken })}
              />
              <TextSettingField
                label={t('settings.notifications.telegram.chatId')}
                value={settings.notifications.telegram.chatId}
                placeholder="123456789"
                onSave={(chatId) => applyNotificationService('telegram', { chatId })}
              />
            </div>
            <div className="hint">{t('settings.notifications.telegram.hint')}</div>
          </NotificationServiceSection>

          <NotificationServiceSection
            title="ntfy"
            service="ntfy"
            enableLabel={t('settings.notifications.ntfy.enable')}
            enabled={settings.notifications.ntfy.enabled}
            disabled={saving}
            onToggle={(enabled) => applyNotificationService('ntfy', { enabled })}
          >
            <div className="form-row">
              <TextSettingField
                label={t('settings.notifications.ntfy.server')}
                value={settings.notifications.ntfy.server}
                placeholder="https://ntfy.sh"
                onSave={(server) => applyNotificationService('ntfy', { server })}
              />
              <TextSettingField
                label={t('settings.notifications.ntfy.topic')}
                value={settings.notifications.ntfy.topic}
                onSave={(topic) => applyNotificationService('ntfy', { topic })}
              />
            </div>
            <div className="form-row">
              <TextSettingField
                label={t('settings.notifications.ntfy.token')}
                value={settings.notifications.ntfy.token ?? ''}
                password
                onSave={(token) => applyNotificationService('ntfy', { token: token || undefined })}
              />
            </div>
            <div className="hint">{t('settings.notifications.ntfy.hint')}</div>
          </NotificationServiceSection>

          <NotificationServiceSection
            title="Discord"
            service="discord"
            enableLabel={t('settings.notifications.discord.enable')}
            enabled={settings.notifications.discord.enabled}
            disabled={saving}
            onToggle={(enabled) => applyNotificationService('discord', { enabled })}
          >
            <div className="form-row">
              <TextSettingField
                label={t('settings.notifications.discord.webhookUrl')}
                value={settings.notifications.discord.webhookUrl}
                password
                placeholder="https://discord.com/api/webhooks/…"
                onSave={(webhookUrl) => applyNotificationService('discord', { webhookUrl })}
              />
            </div>
            <div className="hint">{t('settings.notifications.discord.hint')}</div>
          </NotificationServiceSection>

          <NotificationServiceSection
            title={t('settings.notifications.custom.title')}
            service="custom"
            enableLabel={t('settings.notifications.custom.enable')}
            enabled={settings.notifications.custom.enabled}
            disabled={saving}
            onToggle={(enabled) => applyNotificationService('custom', { enabled })}
          >
            <CustomNotificationFields
              custom={settings.notifications.custom}
              disabled={saving}
              onSave={(patch) => applyNotificationService('custom', patch)}
            />
            <div className="hint mt-8">{t('settings.notifications.custom.hint')}</div>
          </NotificationServiceSection>
        </div>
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

      {/* -------------------------------------------------- Windows-Autostart */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.autostart.title')}</div>
            <div className="card-meta">{t('settings.autostart.subtitle')}</div>
          </div>
          <Toggle
            label={t('settings.autostart.enable')}
            checked={autostartStatus?.openAtLogin === true}
            disabled={autostartBusy || autostartStatus?.available !== true}
            onChange={(enabled) => void changeAutostart(enabled)}
          />
        </div>
        <div className="card-meta mt-8">
          {autostartStatus?.error ? (
            <span style={{ color: 'var(--red)' }}>{autostartStatus.error}</span>
          ) : autostartStatus?.available !== true ? (
            t('settings.autostart.unavailable')
          ) : (
            ''
          )}
        </div>
      </div>

      {/* -------------------------------------------------- Hintergrundbetrieb (Tray) */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('settings.tray.title')}</div>
            <div className="card-meta">{t('settings.tray.subtitle')}</div>
          </div>
          <Toggle
            label={t('settings.tray.enable')}
            checked={settings.closeToTray}
            disabled={saving}
            onChange={(on) => void apply({ closeToTray: on })}
          />
        </div>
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

      {deleteLanguagePack && (
        <ConfirmDialog
          title={t('settings.language.deleteTitle')}
          message={t('settings.language.deleteMessage', { name: deleteLanguagePack.name })}
          confirmLabel={t('common.delete')}
          danger
          onConfirm={() => void deleteCustomLanguage()}
          onCancel={() => setDeleteLanguagePack(null)}
        />
      )}
    </div>
  );
}
