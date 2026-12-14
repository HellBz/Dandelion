import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, DatasetFile } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ErrorBox, Field, Spinner } from '../components';
import { setDirtyGuard, clearDirtyGuard } from '../dirtyGuard';

type FileKind = DatasetFile['kind'];

interface CustomFieldRow {
  id: string;
  key: string;
  value: string;
}

type CustomRowsConversion =
  | { ok: true; record: Record<string, string> }
  | { ok: false; error: string };

const FILE_SECTIONS: Array<{ kind: FileKind; title: string; addLabel: string }> = [
  { kind: 'image', title: 'Bilder', addLabel: 'Bilder hinzufügen' },
  { kind: 'model', title: '3D-Modelle', addLabel: '3D-Modelle hinzufügen' },
  { kind: 'gcode', title: 'Druckdateien', addLabel: 'Druckdateien hinzufügen' },
  { kind: 'other', title: 'Sonstige', addLabel: 'Dateien hinzufügen' },
];

const FILE_KIND_LABELS: Record<FileKind, string> = {
  image: 'Bild',
  model: '3D-Modell',
  gcode: 'Druckdatei',
  other: 'Sonstige',
};

const fileRemoveButtonStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: 'var(--text-dim)',
  cursor: 'pointer',
  fontSize: 14,
  lineHeight: 1,
  padding: 0,
};

let customFieldRowCounter = 0;

function nextCustomFieldRowId(): string {
  customFieldRowCounter += 1;
  return `custom-field-${customFieldRowCounter}`;
}

function rowsLikeFromRecord(record: Record<string, string>): Array<{ key: string; value: string }> {
  return Object.entries(record).map(([key, value]) => ({ key, value }));
}

function rowsFromRecord(record: Record<string, string>): CustomFieldRow[] {
  return rowsLikeFromRecord(record).map((row) => ({ ...row, id: nextCustomFieldRowId() }));
}

function customRowsSnapshot(rows: Array<{ key: string; value: string }>): Array<[string, string]> {
  return rows
    .map((row): [string, string] => [row.key.trim(), row.value])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

function editableSnapshot(
  dataset: Pick<Dataset, 'title' | 'shortDescription' | 'description' | 'tags'>,
  rows: Array<{ key: string; value: string }>,
): string {
  return JSON.stringify({
    title: dataset.title,
    shortDescription: dataset.shortDescription ?? '',
    description: dataset.description,
    tags: dataset.tags,
    customFields: customRowsSnapshot(rows),
  });
}

function customRowsToRecord(rows: CustomFieldRow[]): CustomRowsConversion {
  const record: Record<string, string> = {};

  for (const row of rows) {
    const key = row.key.trim();
    if (!key) {
      return {
        ok: false,
        error: 'Jedes eigene Feld benötigt einen Schlüssel. Ergänze den Schlüssel oder entferne die leere Zeile.',
      };
    }
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      return { ok: false, error: `Der Feldname „${key}“ ist doppelt vorhanden.` };
    }
    record[key] = row.value;
  }

  return { ok: true, record };
}

function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim();
}

function tagsFromInput(raw: string): string[] {
  return raw
    .split(',')
    .map(normalizeTag)
    .filter((tag) => tag.length > 0);
}

function mergeTags(existing: string[], incoming: string[]): string[] {
  const result = [...existing];
  const seen = new Set(existing.map((tag) => tag.toLowerCase()));

  for (const tag of incoming) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
  }

  return result;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function DatasetEditor(props: ViewProps & { datasetId: string }) {
  const { datasetId } = props;
  const [savedDataset, setSavedDataset] = useState<Dataset | null>(null);
  const [draft, setDraft] = useState<Dataset | null>(null);
  const [customRows, setCustomRows] = useState<CustomFieldRow[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSavedBadge, setShowSavedBadge] = useState(false);
  const [fileAction, setFileAction] = useState<string | null>(null);
  const [openingFolder, setOpeningFolder] = useState(false);
  const savedBadgeTimer = useRef<number | null>(null);
  const draftRef = useRef<Dataset | null>(null);
  const customRowsRef = useRef<CustomFieldRow[]>([]);
  const tagInputRef = useRef('');
  const dirtyRef = useRef(false);

  const updateTagInput = (value: string) => {
    tagInputRef.current = value;
    setTagInput(value);
  };

  useLayoutEffect(() => {
    draftRef.current = draft;
    customRowsRef.current = customRows;
    tagInputRef.current = tagInput;
  }, [draft, customRows, tagInput]);

  useEffect(() => {
    return () => {
      if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadDataset() {
      setLoading(true);
      setError(null);
      setSavedDataset(null);
      setDraft(null);
      setCustomRows([]);
      updateTagInput('');
      setShowSavedBadge(false);

      try {
        const datasets = await window.multifile.listDatasets();
        if (cancelled) return;
        const dataset = datasets.find((entry) => entry.id === datasetId);
        if (!dataset) {
          setError('Der Datensatz wurde nicht gefunden.');
        } else {
          setSavedDataset(dataset);
          setDraft(dataset);
          setCustomRows(rowsFromRecord(dataset.customFields));
        }
      } catch (err) {
        if (!cancelled) setError(`Der Datensatz konnte nicht geladen werden: ${errorMessage(err)}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDataset();
    return () => {
      cancelled = true;
    };
  }, [datasetId]);

  const dirty = useMemo(() => {
    if (!savedDataset || !draft) return false;
    return (
      editableSnapshot(draft, customRows) !==
      editableSnapshot(savedDataset, rowsLikeFromRecord(savedDataset.customFields))
    );
  }, [savedDataset, draft, customRows]);
  const hasPendingTagInput = useMemo(() => tagsFromInput(tagInput).length > 0, [tagInput]);
  const hasUnsavedChanges = dirty || hasPendingTagInput;

  useLayoutEffect(() => {
    dirtyRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  useEffect(() => {
    setDirtyGuard(() => dirtyRef.current);
    return () => clearDirtyGuard();
  }, []);

  const flashSavedBadge = () => {
    setShowSavedBadge(true);
    if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    savedBadgeTimer.current = window.setTimeout(() => {
      setShowSavedBadge(false);
      savedBadgeTimer.current = null;
    }, 2000);
  };

  const consumePendingTagInput = (baseDraft: Dataset): Dataset => {
    // setState wäre hier zu spät: Der offene Tag muss bereits in diesem Speicherstand stecken.
    const incoming = tagsFromInput(tagInputRef.current);
    if (incoming.length === 0) return baseDraft;

    const nextDraft = {
      ...baseDraft,
      tags: mergeTags(baseDraft.tags, incoming),
    };
    draftRef.current = nextDraft;
    setDraft(nextDraft);
    updateTagInput('');
    return nextDraft;
  };

  const persistDraft = async (showFeedback: boolean): Promise<Dataset | null> => {
    const baseDraft = draftRef.current ?? draft;
    if (!baseDraft) return null;

    const draftToSave = consumePendingTagInput(baseDraft);
    const rowsToSave = customRowsRef.current;
    const conversion = customRowsToRecord(rowsToSave);
    if (!conversion.ok) {
      setError(conversion.error);
      return null;
    }

    const snapshotAtSaveStart = editableSnapshot(draftToSave, rowsToSave);
    setSaving(true);
    setError(null);
    try {
      const updated = await window.multifile.updateDataset({
        ...draftToSave,
        customFields: conversion.record,
      });

      // Falls während des kurzen IPC-Speicherns bereits weitergetippt wurde,
      // diese neueren Eingaben nicht mit der Server-Antwort überschreiben.
      const currentDraft = draftRef.current;
      const currentRows = customRowsRef.current;
      const changedDuringSave =
        currentDraft !== null && editableSnapshot(currentDraft, currentRows) !== snapshotAtSaveStart;

      setSavedDataset(updated);
      if (currentDraft && changedDuringSave) {
        setDraft({
          ...updated,
          title: currentDraft.title,
          shortDescription: currentDraft.shortDescription,
          description: currentDraft.description,
          tags: currentDraft.tags,
          customFields: currentDraft.customFields,
        });
      } else {
        setDraft(updated);
        setCustomRows(rowsFromRecord(updated.customFields));
      }

      if (showFeedback) flashSavedBadge();
      return updated;
    } catch (err) {
      setError(`Der Datensatz konnte nicht gespeichert werden: ${errorMessage(err)}`);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const prepareFileOperation = async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    return (await persistDraft(false)) !== null;
  };

  const applyFileOperationResult = (updated: Dataset) => {
    setSavedDataset(updated);
    setDraft((current) => {
      if (!current) return updated;
      return {
        ...updated,
        title: current.title,
        shortDescription: current.shortDescription,
        description: current.description,
        tags: current.tags,
        customFields: current.customFields,
      };
    });
  };

  const handleSave = () => {
    if (!saving) void persistDraft(true);
  };

  const handleBack = () => {
    props.nav.goBack();
  };

  const patchDraft = (patch: Partial<Pick<Dataset, 'title' | 'shortDescription' | 'description'>>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  };

  const addTags = (raw: string) => {
    const incoming = tagsFromInput(raw);
    if (incoming.length === 0) return;

    setDraft((current) =>
      current
        ? {
            ...current,
            tags: mergeTags(current.tags, incoming),
          }
        : current,
    );
  };

  const handleTagInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (!value.includes(',')) {
      updateTagInput(value);
      return;
    }

    const parts = value.split(',');
    addTags(parts.slice(0, -1).join(','));
    updateTagInput(parts[parts.length - 1]);
  };

  const handleTagKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' && event.key !== ',') return;
    event.preventDefault();
    addTags(tagInput);
    updateTagInput('');
  };

  const removeTag = (index: number) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            tags: current.tags.filter((_, tagIndex) => tagIndex !== index),
          }
        : current,
    );
  };

  const handleImportFiles = async (kind: FileKind) => {
    if (!draft || fileAction) return;

    const actionKey = `import:${kind}`;
    setFileAction(actionKey);
    setError(null);
    try {
      if (!(await prepareFileOperation())) return;
      const updated = await window.multifile.importFiles(datasetId, kind);
      applyFileOperationResult(updated);
    } catch (err) {
      setError(`Dateien konnten nicht importiert werden: ${errorMessage(err)}`);
    } finally {
      setFileAction(null);
    }
  };

  const handleRemoveFile = async (file: DatasetFile) => {
    if (!draft || fileAction) return;

    const actionKey = `remove:${file.file}`;
    setFileAction(actionKey);
    setError(null);
    try {
      if (!(await prepareFileOperation())) return;
      const updated = await window.multifile.removeFile(datasetId, file.file);
      applyFileOperationResult(updated);
    } catch (err) {
      setError(`Die Datei konnte nicht entfernt werden: ${errorMessage(err)}`);
    } finally {
      setFileAction(null);
    }
  };

  const handleOpenFolder = async () => {
    setOpeningFolder(true);
    setError(null);
    try {
      await window.multifile.openDatasetFolder(datasetId);
    } catch (err) {
      setError(`Der Datensatz-Ordner konnte nicht geöffnet werden: ${errorMessage(err)}`);
    } finally {
      setOpeningFolder(false);
    }
  };

  const addCustomFieldRow = () => {
    setCustomRows((current) => [...current, { id: nextCustomFieldRowId(), key: '', value: '' }]);
  };

  const updateCustomFieldRow = (id: string, patch: Partial<Pick<CustomFieldRow, 'key' | 'value'>>) => {
    setCustomRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeCustomFieldRow = (id: string) => {
    setCustomRows((current) => current.filter((row) => row.id !== id));
  };

  if (loading) {
    return (
      <div className="card flex-center gap-8">
        <Spinner />
        <span className="muted">Datensatz wird geladen…</span>
      </div>
    );
  }

  if (!draft) {
    return (
      <>
        <div className="page-header">
          <div>
            <div className="page-title">Datensatz bearbeiten</div>
            <div className="page-subtitle">Der Datensatz konnte nicht geladen werden.</div>
          </div>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => props.nav.goBack()}>
              ← Zurück
            </button>
          </div>
        </div>
        {error && <ErrorBox message={error} onClose={() => setError(null)} />}
        <div className="card">
          <button type="button" className="btn" onClick={() => props.nav.go({ view: 'datasets' })}>
            Zu den Datensätzen
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="flex-center gap-8">
            <div className="page-title">Datensatz bearbeiten</div>
            {hasUnsavedChanges ? (
              <Badge color="amber">Ungespeichert</Badge>
            ) : (
              showSavedBadge && <Badge color="green">Gespeichert</Badge>
            )}
          </div>
          <div className="page-subtitle">
            {draft.title.trim() || 'Ohne Titel'} · Zuletzt geändert:{' '}
            {new Date(draft.updatedAt).toLocaleString('de-DE')}
          </div>
        </div>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={handleBack}>
            ← Zurück
          </button>
          <button type="button" className="btn" onClick={() => void handleOpenFolder()} disabled={openingFolder}>
            {openingFolder && <Spinner />}
            Ordner öffnen
          </button>
          <button type="button" className="btn primary" onClick={handleSave} disabled={!hasUnsavedChanges || saving}>
            {saving && <Spinner />}
            Speichern
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header">
          <div className="card-title">Grunddaten</div>
        </div>
        <Field label="Titel">
          <input
            className="input"
            value={draft.title}
            onChange={(event) => patchDraft({ title: event.target.value })}
            placeholder="Titel des Datensatzes"
          />
        </Field>
        <Field label="Kurzbeschreibung (optional)">
          <input
            className="input"
            value={draft.shortDescription ?? ''}
            onChange={(event) => patchDraft({ shortDescription: event.target.value })}
            placeholder="Kurze Zusammenfassung für Listen oder Vorschauen"
          />
        </Field>
        <Field label="Beschreibung">
          <textarea
            className="textarea"
            rows={8}
            value={draft.description}
            onChange={(event) => patchDraft({ description: event.target.value })}
            placeholder="Ausführliche Beschreibung des Inhalts"
          />
        </Field>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">Tags</div>
          <div className="card-meta">{draft.tags.length} {draft.tags.length === 1 ? 'Tag' : 'Tags'}</div>
        </div>
        <Field
          label="Tags"
          hint="Enter oder Komma fügt den Tag hinzu. Duplikate werden ignoriert; ein führendes # wird entfernt."
        >
          {draft.tags.length > 0 ? (
            <div className="tag-list mb-8">
              {draft.tags.map((tag, index) => (
                <span className="tag-chip" key={`${tag}-${index}`}>
                  {tag}
                  <button
                    type="button"
                    aria-label={`Tag ${tag} entfernen`}
                    onClick={() => removeTag(index)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <div className="faint mb-8">Noch keine Tags vorhanden.</div>
          )}
          <input
            className="input"
            value={tagInput}
            onChange={handleTagInputChange}
            onKeyDown={handleTagKeyDown}
            placeholder="Tag eingeben und mit Enter oder Komma hinzufügen"
          />
        </Field>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Dateien</div>
            <div className="card-meta">
              {draft.files.length} {draft.files.length === 1 ? 'Datei' : 'Dateien'} im Datensatz
            </div>
          </div>
        </div>

        {FILE_SECTIONS.map((section, index) => {
          const files = draft.files.filter((file) => file.kind === section.kind);
          const importActionKey = `import:${section.kind}`;
          return (
            <div key={section.kind} className={index === 0 ? 'mt-8' : 'mt-16'}>
              <div className="flex-between gap-8">
                <div>
                  {section.title} <span className="faint">({files.length})</span>
                </div>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => void handleImportFiles(section.kind)}
                  disabled={fileAction !== null || saving}
                >
                  {fileAction === importActionKey && <Spinner />}
                  {section.addLabel}
                </button>
              </div>

              {files.length === 0 ? (
                <div className="faint mt-8">Keine Dateien in dieser Gruppe.</div>
              ) : (
                <div className="flex wrap gap-8 mt-8">
                  {files.map((file) => (
                    <span className="file-pill" key={file.file} title={`Gespeichert als ${file.file}`}>
                      <span className="kind">{FILE_KIND_LABELS[file.kind]}</span>
                      <span>{file.originalName}</span>
                      <button
                        type="button"
                        style={fileRemoveButtonStyle}
                        aria-label={`${file.originalName} entfernen`}
                        title="Datei entfernen"
                        disabled={fileAction !== null || saving}
                        onClick={() => void handleRemoveFile(file)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">Eigene Felder</div>
        </div>
        <Field
          label="Schlüssel-Wert-Paare"
          hint="Eigene Felder, z. B. für seiten-spezifische Angaben. In Flows als custom:schluessel nutzbar."
        >
          {customRows.length === 0 && <div className="faint mb-8">Noch keine eigenen Felder vorhanden.</div>}
          {customRows.map((row) => (
            <div className="flex gap-8 mb-8" key={row.id}>
              <input
                className="input"
                style={{ flex: 1 }}
                value={row.key}
                onChange={(event) => updateCustomFieldRow(row.id, { key: event.target.value })}
                placeholder="Schlüssel"
              />
              <input
                className="input"
                style={{ flex: 2 }}
                value={row.value}
                onChange={(event) => updateCustomFieldRow(row.id, { value: event.target.value })}
                placeholder="Wert"
              />
              <button type="button" className="btn small danger" onClick={() => removeCustomFieldRow(row.id)}>
                Löschen
              </button>
            </div>
          ))}
          <button type="button" className="btn small" onClick={addCustomFieldRow}>
            + Feld hinzufügen
          </button>
        </Field>
      </div>

      <div className="flex gap-8 mt-16">
        <button type="button" className="btn ghost" onClick={handleBack}>
          ← Zurück
        </button>
        <div className="grow" />
        <button type="button" className="btn primary" onClick={handleSave} disabled={!hasUnsavedChanges || saving}>
          {saving && <Spinner />}
          Speichern
        </button>
      </div>
    </>
  );
}
