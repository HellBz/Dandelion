import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dataset } from '@shared/types';
import type { ViewProps } from '../nav';
import { ConfirmDialog, EmptyState, ErrorBox, Spinner } from '../components';

const descriptionPreviewStyle = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
  minHeight: '3em',
  margin: '10px 0',
} as React.CSSProperties;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fileSummary(dataset: Dataset): string {
  const imageCount = dataset.files.filter((file) => file.kind === 'image').length;
  const otherCount = dataset.files.length - imageCount;
  const parts: string[] = [];

  if (imageCount > 0) parts.push(`${imageCount} ${imageCount === 1 ? 'Bild' : 'Bilder'}`);
  if (otherCount > 0) parts.push(`${otherCount} ${otherCount === 1 ? 'Datei' : 'Dateien'}`);

  return parts.length > 0 ? parts.join(' · ') : 'Keine Dateien';
}

function formatUpdatedAt(value: string): string {
  return new Date(value).toLocaleString('de-DE');
}

export function DatasetsView(props: ViewProps) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [datasetToDelete, setDatasetToDelete] = useState<Dataset | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await window.multifile.listDatasets();
      setDatasets(list);
    } catch (err) {
      setError(`Datensätze konnten nicht geladen werden: ${errorMessage(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedDatasets = useMemo(
    () => [...datasets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [datasets],
  );

  const openDataset = (datasetId: string) => {
    props.nav.go({ view: 'datasetEditor', datasetId });
  };

  const createDataset = async () => {
    setCreating(true);
    setError(null);
    try {
      const dataset = await window.multifile.createDataset({ title: 'Neuer Datensatz' });
      props.nav.go({ view: 'datasetEditor', datasetId: dataset.id });
    } catch (err) {
      setError(`Datensatz konnte nicht erstellt werden: ${errorMessage(err)}`);
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!datasetToDelete || deleteBusy) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await window.multifile.deleteDataset(datasetToDelete.id);
      setDatasets((current) => current.filter((dataset) => dataset.id !== datasetToDelete.id));
      setDatasetToDelete(null);
    } catch (err) {
      setError(`Datensatz konnte nicht gelöscht werden: ${errorMessage(err)}`);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Datensätze</div>
          <div className="page-subtitle">Wiederverwendbare Inhalte zum Veröffentlichen</div>
        </div>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => void createDataset()} disabled={creating}>
            {creating && <Spinner />}
            + Neuer Datensatz
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner />
          <span className="muted">Datensätze werden geladen…</span>
        </div>
      ) : sortedDatasets.length === 0 && !error ? (
        <EmptyState
          icon="📦"
          title="Noch keine Datensätze"
          text="Hier verwaltest du Modelle und Inhalte mit Bildern, Tags und Dateien. Datensätze lassen sich später beim Veröffentlichen wiederverwenden."
          action={
            <button type="button" className="btn primary" onClick={() => void createDataset()} disabled={creating}>
              + Neuer Datensatz
            </button>
          }
        />
      ) : (
        <div className="grid-2">
          {sortedDatasets.map((dataset) => (
            <article
              key={dataset.id}
              className="card hoverable"
              onClick={() => openDataset(dataset.id)}
            >
              <div className="card-header">
                <div className="card-title">{dataset.title.trim() || 'Ohne Titel'}</div>
                <div className="card-actions">
                  <button
                    type="button"
                    className="btn small"
                    onClick={(event) => {
                      event.stopPropagation();
                      openDataset(dataset.id);
                    }}
                  >
                    Bearbeiten
                  </button>
                  <button
                    type="button"
                    className="btn small danger"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDatasetToDelete(dataset);
                    }}
                  >
                    Löschen
                  </button>
                </div>
              </div>

              <p className="muted" style={descriptionPreviewStyle}>
                {dataset.description.trim() || 'Keine Beschreibung'}
              </p>

              {dataset.tags.length > 0 && (
                <div className="tag-list mb-8">
                  {dataset.tags.slice(0, 5).map((tag, index) => (
                    <span className="tag-chip" key={`${tag}-${index}`}>
                      {tag}
                    </span>
                  ))}
                  {dataset.tags.length > 5 && (
                    <span className="tag-chip">+{dataset.tags.length - 5} weitere</span>
                  )}
                </div>
              )}

              <div className="flex-between gap-8 faint mt-8">
                <span>{fileSummary(dataset)}</span>
                <span>Geändert: {formatUpdatedAt(dataset.updatedAt)}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {datasetToDelete && (
        <ConfirmDialog
          title="Datensatz löschen"
          message={`Möchtest du „${datasetToDelete.title}“ wirklich löschen? Alle zugehörigen Dateien werden ebenfalls entfernt.`}
          confirmLabel={deleteBusy ? 'Löschen…' : 'Löschen'}
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDatasetToDelete(null)}
        />
      )}
    </>
  );
}
