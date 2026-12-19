import { useEffect, useState } from 'react';
import type { SecretMeta } from '@shared/types';
import { ConfirmDialog, Spinner } from '../components';
import { currentLocale, useI18n } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Eigene Navigationsansicht „Geheimnisse": zentrale Secrets-Verwaltung
 * (write-only wie bei GitHub Secrets). Die Tabelle zeigt nur Namen und
 * Änderungszeitpunkt — Werte verlassen den Main-Prozess niemals in Richtung
 * Oberfläche. Beim Bearbeiten gilt: leeres Wert-Feld = unverändert lassen.
 *
 * Die Ansicht ist aus der Einstellungs-Karte hervorgegangen und folgt jetzt
 * dem Aufbau der anderen Views: Kopfzeile mit Titel, Untertitel und der
 * „Neues Geheimnis"-Aktion, darunter die Karte mit Tabelle und Formular.
 */
export function SecretsView() {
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
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.secrets')}</div>
          <div className="page-subtitle">{t('settings.secrets.subtitle')}</div>
        </div>
        <div className="actions">
          <button type="button" className="btn primary" disabled={busy} onClick={openNewForm}>
            + {t('settings.secrets.new')}
          </button>
        </div>
      </div>

      <div className="card">
        {error && (
          <div className="hint" style={{ color: 'var(--red)' }}>
            {t('errors.secretsLoad', { error })}
            <button type="button" className="btn ghost small" style={{ marginLeft: 8 }} onClick={() => setError(null)}>
              ×
            </button>
          </div>
        )}

        {form && (
          <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 16, marginBottom: 16 }}>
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
          <div className="flex-center gap-8">
            <Spinner />
          </div>
        ) : secrets.length === 0 ? (
          <div className="faint">{t('settings.secrets.empty')}</div>
        ) : (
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
