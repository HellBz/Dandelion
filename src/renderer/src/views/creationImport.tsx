import { useState } from 'react';
import type { CreationImportResult } from '@shared/types';
import type { Nav } from '../nav';
import { Modal, Notice, Spinner } from '../components';
import { useI18n } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * „Importieren"-Knopf für die Seiten- und Formular-Übersicht.
 * Kapselt den kompletten Ablauf: nativer Öffnendialog (im Main-Prozess),
 * Import mit neuen IDs, Erfolgsdialog mit Warnhinweisen und Navigation zum
 * importierten Objekt. Der Backend-Endpunkt erkennt selbst, ob die Datei
 * eine Seite oder ein Formular enthält.
 */
export function CreationImportButton(props: {
  nav: Nav;
  /** Fehlermeldungen werden dem jeweiligen View zur Anzeige in seiner ErrorBox übergeben */
  onError: (message: string) => void;
  /** Nach erfolgreichem Import die Liste neu laden, damit das Objekt sofort sichtbar ist */
  onImported?: () => void;
}) {
  const { t } = useI18n();
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<CreationImportResult | null>(null);

  async function startImport() {
    if (importing) return;
    setImporting(true);
    try {
      const imported = await window.multifile.importCreation();
      // null = Nutzer hat den Öffnendialog abgebrochen — dann passiert nichts.
      if (imported) {
        setResult(imported);
        props.onImported?.();
      }
    } catch (err) {
      props.onError(t('share.importFailed', { error: errorMessage(err) }));
    } finally {
      setImporting(false);
    }
  }

  function openImported() {
    const imported = result;
    setResult(null);
    if (!imported) return;
    if (imported.kind === 'site') {
      props.nav.go({ view: 'siteDetail', siteId: imported.id });
    } else {
      props.nav.go({ view: 'formDetail', formId: imported.id });
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => void startImport()}
        disabled={importing}
        title={t('share.importHint')}
      >
        {importing && <Spinner />}
        {importing ? t('share.importing') : t('share.import')}
      </button>

      {result && (
        <Modal
          title={t('share.importedTitle')}
          onClose={() => setResult(null)}
          footer={
            <>
              <button type="button" className="btn ghost" onClick={() => setResult(null)}>
                {t('common.close')}
              </button>
              <button type="button" className="btn primary" onClick={openImported}>
                {t('common.open')}
              </button>
            </>
          }
        >
          <p>{t('share.importedText', { name: result.name })}</p>
          {result.warnings.length > 0 && (
            <Notice kind="warning">
              <strong>{t('share.importWarningsTitle')}</strong>
              <ul>
                {result.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </Notice>
          )}
        </Modal>
      )}
    </>
  );
}
