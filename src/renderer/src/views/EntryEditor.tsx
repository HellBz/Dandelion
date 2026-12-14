import { useEffect, useState } from 'react';
import type { Dataset, FormTemplate } from '@shared/types';
import type { ViewProps } from '../nav';
import { EmptyState, ErrorBox, Spinner } from '../components';
import { clearDirtyGuard, setDirtyGuard } from '../dirtyGuard';
import { EntryForm, isEntryFormDirty } from './EntryForm';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('de-DE');
}

export function EntryEditor({ nav, formId, datasetId }: ViewProps & { formId: string; datasetId: string }) {
  const [form, setForm] = useState<FormTemplate | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setForm(null);
      setDataset(null);

      try {
        // listForms zuerst, damit eine eventuell nötige Migration abgeschlossen ist.
        const forms = await window.multifile.listForms();
        const foundForm = forms.find((candidate) => candidate.id === formId) ?? null;
        const datasets = await window.multifile.listDatasets();
        const foundDataset = datasets.find((candidate) => candidate.id === datasetId) ?? null;
        if (cancelled) return;

        if (!foundForm) {
          setError('Das Formular zu diesem Eintrag wurde nicht gefunden.');
        } else if (!foundDataset) {
          setError('Der Eintrag wurde nicht gefunden.');
        } else if (foundDataset.formId !== formId) {
          setError('Dieser Eintrag gehört nicht zu diesem Formular.');
        } else {
          setForm(foundForm);
          setDataset(foundDataset);
        }
      } catch (err) {
        if (!cancelled) setError(`Der Eintrag konnte nicht geladen werden: ${errorMessage(err)}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [formId, datasetId]);

  useEffect(() => {
    setDirtyGuard(() => isEntryFormDirty(datasetId));
    return () => clearDirtyGuard();
  }, [datasetId]);

  const backButton = (
    <button type="button" className="btn ghost mb-16" onClick={() => nav.goBack()}>
      ← Zurück
    </button>
  );

  if (loading) {
    return (
      <div>
        {backButton}
        <div className="card flex-center gap-8">
          <Spinner />
          <span className="muted">Eintrag wird geladen…</span>
        </div>
      </div>
    );
  }

  if (!form || !dataset) {
    return (
      <div>
        {backButton}
        {error && <ErrorBox message={error} onClose={() => setError(null)} />}
        <EmptyState
          icon="📝"
          title="Eintrag nicht gefunden"
          text="Der angeforderte Eintrag existiert nicht mehr, gehört zu einem anderen Formular oder konnte nicht geladen werden."
          action={
            <button type="button" className="btn" onClick={() => nav.go({ view: 'formDetail', formId })}>
              Zum Formular
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      {backButton}

      <div className="page-header">
        <div>
          <div className="page-title">Eintrag bearbeiten</div>
          <div className="page-subtitle">
            {form.name} · Zuletzt geändert: {formatDate(dataset.updatedAt)}
          </div>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <EntryForm
          form={form}
          dataset={dataset}
          onSaved={(updated) => {
            setDataset(updated);
          }}
        />
      </div>
    </div>
  );
}
