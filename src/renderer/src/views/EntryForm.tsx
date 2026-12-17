import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, DatasetFile, FormFieldDef, FormTemplate } from '@shared/types';
import { Badge, ErrorBox, Field, Spinner } from '../components';
import { staticT as t, useI18n } from '../i18n';

type FileKind = DatasetFile['kind'];

function fileKindLabel(kind: FileKind): string {
  return t(`fileKind.${kind}` as Parameters<typeof t>[0]);
}

// ---------------------------------------------------------------------------
// Semantische Bildtypen (Rollen)
//
// Das Datenmodell hat kein eigenes Rollen-Feld. Die Rolle wird deshalb im
// vorhandenen `caption`-Feld von DatasetFile kodiert:
//
//    role:coverWide            -> Cover quer (Web, 4:3)
//    role:coverTall            -> Cover hochkant (App, 3:4)
//    role:gallery              -> Galerie (Standard)
//    role:print                -> Druckfoto
//
// Optional kann dahinter ein freier Bildtext stehen, z. B.:
//    role:coverWide Aufnahme von der Seite
//
// Captions ohne dieses Präfix gelten als Galerie-Bilder; ihr Text wird beim
// Zuordnen einer Rolle als Freitext hinter der Rolle erhalten.
// ---------------------------------------------------------------------------

export type ImageRole = 'coverWide' | 'coverTall' | 'gallery' | 'print';

/** Anzeigereihenfolge der Gruppen im Editor */
export const IMAGE_ROLE_ORDER: ImageRole[] = ['coverWide', 'coverTall', 'gallery', 'print'];

export function imageRoleLabel(role: ImageRole): string {
  return t(`imageRole.${role}` as Parameters<typeof t>[0]);
}

/** Kurzform für Badges und kompakte Übersichten */
export function imageRoleShortLabel(role: ImageRole): string {
  return role === 'coverWide' || role === 'coverTall'
    ? t(`imageRole.${role}.short` as Parameters<typeof t>[0])
    : t(`imageRole.${role}` as Parameters<typeof t>[0]);
}

/** Erklärtexte je Kategorie (Plattform-Bezug, z. B. Creality Cloud) */
function imageRoleHint(role: ImageRole): string {
  return t(`imageRole.${role}.hint` as Parameters<typeof t>[0]);
}

const IMAGE_ROLE_CAPTION_PATTERN = /^role:(coverWide|coverTall|gallery|print)(?:\s+([\s\S]*))?$/;

/** Liest Rolle und optionalen Freitext aus einem caption-Wert. Default: Galerie. */
export function parseImageCaption(caption: string | undefined): { role: ImageRole; text: string } {
  if (!caption) return { role: 'gallery', text: '' };
  const match = IMAGE_ROLE_CAPTION_PATTERN.exec(caption.trim());
  if (match) {
    return { role: match[1] as ImageRole, text: (match[2] ?? '').trim() };
  }
  // Fremde/ältere Captions: als Freitext behandeln, Rolle ist der Standard.
  return { role: 'gallery', text: caption.trim() };
}

/** Baut den caption-String aus Rolle und optionalem Freitext. */
export function encodeImageCaption(role: ImageRole, text = ''): string {
  const trimmed = text.trim();
  return trimmed ? `role:${role} ${trimmed}` : `role:${role}`;
}

/** Die zugeordnete Kategorie eines Bildes (nie null, Default: Galerie). */
export function imageRoleOf(file: DatasetFile): ImageRole {
  return parseImageCaption(file.caption).role;
}

// ---------------------------------------------------------------------------
// Bildvorschau
//
// Der Renderer kann Dateien nicht direkt vom Dateisystem lesen (Electron-
// Sicherheitsmodell, file:// ist nicht nutzbar). Sobald der Main-Prozess den
// IPC-Endpunkt `getFileDataUrl(datasetId, file) -> Promise<string>` anbietet,
// werden echte Thumbnails geladen. Die Rückgabe ist eine im <img>-Tag ladbare
// URL (z. B. data:-URL). Bis dahin zeigt die Vorschau Platzhalter-Kacheln.
// ---------------------------------------------------------------------------

type FileDataUrlApi = {
  getFileDataUrl?: (datasetId: string, file: string) => Promise<string>;
};

function fileDataUrlEndpoint(): FileDataUrlApi['getFileDataUrl'] {
  return (window.multifile as typeof window.multifile & FileDataUrlApi).getFileDataUrl;
}

/** Gibt es bereits einen IPC-Endpunkt für Bilddaten? */
export function imagePreviewAvailable(): boolean {
  return typeof fileDataUrlEndpoint() === 'function';
}

/** Session-weiter Cache für geladene Vorschau-URLs (data:-URLs können groß sein). */
const previewUrlCache = new Map<string, string>();

function previewCacheKey(datasetId: string, file: string): string {
  return `${datasetId}/${file}`;
}

function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toUpperCase();
}

/**
 * Vorschau-Box für ein Bild. Lädt die Bilddaten über den (noch zu
 * ergänzenden) IPC-Endpunkt, solange er fehlt: Platzhalter mit Icon.
 */
function ImageThumb(props: { datasetId: string; file: DatasetFile }) {
  const { t, tp, locale } = useI18n();
  const { datasetId, file } = props;
  const cacheKey = previewCacheKey(datasetId, file.file);
  const [url, setUrl] = useState<string | null>(() => previewUrlCache.get(cacheKey) ?? null);

  useEffect(() => {
    if (url) return;
    const endpoint = fileDataUrlEndpoint();
    if (!endpoint) return;

    let cancelled = false;
    endpoint
      .call(window.multifile, datasetId, file.file)
      .then((dataUrl) => {
        if (cancelled || !dataUrl) return;
        previewUrlCache.set(cacheKey, dataUrl);
        setUrl(dataUrl);
      })
      .catch(() => {
        // Kein Bild verfügbar -> Platzhalter bleibt stehen.
      });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, datasetId, file.file, url]);

  if (url) {
    return <img src={url} alt={file.originalName} draggable={false} />;
  }

  const extension = fileExtension(file.originalName);
  return (
    <div className="image-thumb-placeholder" aria-hidden="true">
      <span className="icon">🖼</span>
      {extension && <span className="ext">{extension}</span>}
      <span className="name">{file.originalName}</span>
    </div>
  );
}

const fileRemoveButtonStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: 'var(--text-dim)',
  cursor: 'pointer',
  fontSize: 14,
  lineHeight: 1,
  padding: 0,
};

/**
 * Der EntryForm-Inhalt hält seine ungespeicherten Eingaben intern. Damit die
 * einbettende Route trotzdem einen Dirty-Guard setzen kann, wird der aktuelle
 * Zustand hier dataset-basiert abgelegt. Das ist bewusst kein Dirty-Guard in
 * dieser Komponente selbst.
 */
const dirtyByDatasetId = new Map<string, boolean>();

export function isEntryFormDirty(datasetId: string): boolean {
  return dirtyByDatasetId.get(datasetId) ?? false;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

function sameFileList(a: DatasetFile[], b: DatasetFile[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((file, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      file.file === other.file &&
      file.originalName === other.originalName &&
      file.kind === other.kind &&
      file.caption === other.caption
    );
  });
}

function customFieldName(key: string): string {
  return key.slice('custom:'.length);
}

function textValueForKey(dataset: Dataset, key: string): string {
  if (key === 'title') return dataset.title;
  if (key === 'shortDescription') return dataset.shortDescription ?? '';
  if (key === 'description') return dataset.description;
  if (key.startsWith('custom:')) return dataset.customFields[customFieldName(key)] ?? '';
  return '';
}

function datasetWithTextValue(dataset: Dataset, key: string, value: string): Dataset {
  if (key === 'title') return { ...dataset, title: value };
  if (key === 'shortDescription') return { ...dataset, shortDescription: value };
  if (key === 'description') return { ...dataset, description: value };
  if (key.startsWith('custom:')) {
    return {
      ...dataset,
      customFields: {
        ...dataset.customFields,
        [customFieldName(key)]: value,
      },
    };
  }
  return dataset;
}

/** Text-, Langtext- und Tag-Eingaben bestimmen den Dirty-State; Dateien werden sofort gespeichert. */
function editableSnapshot(dataset: Dataset, form: FormTemplate): string {
  return JSON.stringify(
    form.fields.map((field) => {
      if (field.kind === 'tags') return [field.key, dataset.tags];
      if (field.kind === 'text' || field.kind === 'longtext') return [field.key, textValueForKey(dataset, field.key)];
      return [field.key, null];
    }),
  );
}

/**
 * Übernimmt nur die über das Formular editierbaren Werte aus `source` in `target`.
 * Alle anderen Daten (Dateien, nicht angezeigte eigene Felder, Metadaten) bleiben aus `target`.
 */
function mergeEditableValues(target: Dataset, source: Dataset, form: FormTemplate): Dataset {
  let merged: Dataset = {
    ...target,
    customFields: { ...target.customFields },
  };

  for (const field of form.fields) {
    if (field.kind === 'tags') {
      merged = { ...merged, tags: [...source.tags] };
    } else if (field.kind === 'text' || field.kind === 'longtext') {
      merged = datasetWithTextValue(merged, field.key, textValueForKey(source, field.key));
    }
  }

  return merged;
}

function filesForField(dataset: Dataset, field: FormFieldDef): DatasetFile[] {
  if (field.kind === 'images') return dataset.files.filter((file) => file.kind === 'image');
  if (field.kind === 'files') return dataset.files.filter((file) => file.kind !== 'image');
  return [];
}

function isFieldEmpty(dataset: Dataset, field: FormFieldDef): boolean {
  switch (field.kind) {
    case 'text':
    case 'longtext':
      return textValueForKey(dataset, field.key).trim().length === 0;
    case 'tags':
      return dataset.tags.length === 0;
    case 'images':
    case 'files':
      return filesForField(dataset, field).length === 0;
  }
}

function validateRequiredFields(dataset: Dataset, form: FormTemplate): string | null {
  const missingLabels = form.fields
    .filter((field) => field.required && isFieldEmpty(dataset, field))
    .map((field) => field.label);

  if (missingLabels.length === 0) return null;
  if (missingLabels.length === 1) return t('validation.requiredFieldMissing', { name: missingLabels[0] });
  return t('validation.requiredFieldsMissing', { names: missingLabels.join(', ') });
}

export function EntryForm(props: { form: FormTemplate; dataset: Dataset; onSaved?: (dataset: Dataset) => void }) {
  const { t, tp, locale } = useI18n();
  const { form, dataset, onSaved } = props;
  const [savedDataset, setSavedDataset] = useState<Dataset>(dataset);
  const [draft, setDraft] = useState<Dataset>(dataset);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSavedBadge, setShowSavedBadge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileAction, setFileAction] = useState<string | null>(null);

  const savedBadgeTimer = useRef<number | null>(null);
  const formRef = useRef(form);
  const savedDatasetRef = useRef(savedDataset);
  const draftRef = useRef(draft);
  const tagInputRef = useRef(tagInput);

  const updateTagInput = (value: string) => {
    tagInputRef.current = value;
    setTagInput(value);
  };

  useLayoutEffect(() => {
    formRef.current = form;
    savedDatasetRef.current = savedDataset;
    draftRef.current = draft;
    tagInputRef.current = tagInput;
  }, [form, savedDataset, draft, tagInput]);

  useEffect(() => {
    return () => {
      if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    };
  }, []);

  /**
   * Wenn die einbettende View einen neueren Datensatz übergibt, wird er zur
   * neuen gespeicherten Basis. Lokale, noch ungespeicherte Eingaben bleiben
   * dabei erhalten; Dateien und sonstige nicht editierbare Daten kommen aus
   * dem übergebenen Datensatz.
   */
  useEffect(() => {
    const currentForm = formRef.current;
    const currentBaseline = savedDatasetRef.current;
    const currentDraft = draftRef.current;
    const sameRecord = currentDraft.id === dataset.id;
    const hasPendingInput = tagsFromInput(tagInputRef.current).length > 0;
    const locallyDirty =
      sameRecord &&
      (editableSnapshot(currentDraft, currentForm) !== editableSnapshot(currentBaseline, currentForm) ||
        hasPendingInput);

    savedDatasetRef.current = dataset;
    setSavedDataset(dataset);

    if (!sameRecord || !locallyDirty) {
      draftRef.current = dataset;
      setDraft(dataset);
      updateTagInput('');
      return;
    }

    const merged = mergeEditableValues(dataset, currentDraft, currentForm);
    draftRef.current = merged;
    setDraft(merged);
  }, [dataset]);

  const dirty = useMemo(() => {
    return editableSnapshot(draft, form) !== editableSnapshot(savedDataset, form);
  }, [draft, savedDataset, form]);
  const hasPendingTagInput = useMemo(() => tagsFromInput(tagInput).length > 0, [tagInput]);
  const hasUnsavedChanges = dirty || hasPendingTagInput;

  useLayoutEffect(() => {
    dirtyByDatasetId.set(dataset.id, hasUnsavedChanges);
  }, [dataset.id, hasUnsavedChanges]);

  useEffect(() => {
    return () => {
      dirtyByDatasetId.delete(dataset.id);
    };
  }, [dataset.id]);

  const flashSavedBadge = () => {
    setShowSavedBadge(true);
    if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    savedBadgeTimer.current = window.setTimeout(() => {
      setShowSavedBadge(false);
      savedBadgeTimer.current = null;
    }, 2000);
  };

  const consumePendingTagInput = (baseDraft: Dataset): Dataset => {
    // Wenn jemand einen Tag eingetippt, aber noch nicht Enter gedrückt hat,
    // gehört er beim Speichern trotzdem dazu.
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
    const baseDraft = draftRef.current;
    const draftToSave = consumePendingTagInput(baseDraft);
    const currentForm = formRef.current;

    const validationError = validateRequiredFields(draftToSave, currentForm);
    if (validationError) {
      setError(validationError);
      return null;
    }

    const snapshotAtSaveStart = editableSnapshot(draftToSave, currentForm);
    setSaving(true);
    setError(null);
    try {
      const updated = await window.multifile.updateDataset(draftToSave);

      // Falls während des kurzen Speicherns schon weitergetippt wurde, diese
      // neueren Eingaben nicht mit der Server-Antwort überschreiben.
      const latestDraft = draftRef.current;
      const stillSameRecord = latestDraft.id === updated.id;
      const changedDuringSave =
        stillSameRecord && editableSnapshot(latestDraft, currentForm) !== snapshotAtSaveStart;

      if (stillSameRecord) {
        savedDatasetRef.current = updated;
        setSavedDataset(updated);
        if (changedDuringSave) {
          const merged = mergeEditableValues(updated, latestDraft, currentForm);
          draftRef.current = merged;
          setDraft(merged);
        } else {
          draftRef.current = updated;
          setDraft(updated);
        }
        if (showFeedback) flashSavedBadge();
      }

      onSaved?.(updated);
      return updated;
    } catch (err) {
      setError(t('errors.entrySave', { error: errorMessage(err) }));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const adoptFileOperationResult = (updated: Dataset) => {
    // Dateioperationen sind sofort gespeichert. Aktuelle Texteingaben werden
    // trotzdem nicht verworfen, sondern auf das aktualisierte Ergebnis gelegt.
    const currentForm = formRef.current;
    const latestDraft = draftRef.current;

    if (latestDraft.id === updated.id) {
      const merged = mergeEditableValues(updated, latestDraft, currentForm);
      savedDatasetRef.current = updated;
      draftRef.current = merged;
      setSavedDataset(updated);
      setDraft(merged);
      flashSavedBadge();
    }
    onSaved?.(updated);
  };

  const patchTextField = (key: string, value: string) => {
    setDraft((current) => datasetWithTextValue(current, key, value));
  };

  const addTags = (raw: string) => {
    const incoming = tagsFromInput(raw);
    if (incoming.length === 0) return;

    setDraft((current) => ({
      ...current,
      tags: mergeTags(current.tags, incoming),
    }));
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
    addTags(tagInputRef.current);
    updateTagInput('');
  };

  const removeTag = (index: number) => {
    setDraft((current) => ({
      ...current,
      tags: current.tags.filter((_, tagIndex) => tagIndex !== index),
    }));
  };

  const handleImportFiles = async (kind: FileKind) => {
    if (fileAction || saving) return;

    const actionKey = `import:${kind}`;
    setFileAction(actionKey);
    setError(null);
    try {
      const filesBefore = draftRef.current.files;
      const updated = await window.multifile.importFiles(draftRef.current.id, kind);
      // Beim Abbrechen des Dateidialogs kommt unverändert derselbe Datensatz
      // zurück. Dann gab es auch keine Datei-Speicherung, die man melden müsste.
      if (!sameFileList(filesBefore, updated.files)) {
        adoptFileOperationResult(updated);
      }
    } catch (err) {
      setError(t('errors.filesImport', { error: errorMessage(err) }));
    } finally {
      setFileAction(null);
    }
  };

  const handleRemoveFile = async (file: DatasetFile) => {
    if (fileAction || saving) return;

    const actionKey = `remove:${file.file}`;
    setFileAction(actionKey);
    setError(null);
    try {
      const updated = await window.multifile.removeFile(draftRef.current.id, file.file);
      adoptFileOperationResult(updated);
    } catch (err) {
      setError(t('errors.fileRemove', { error: errorMessage(err) }));
    } finally {
      setFileAction(null);
    }
  };

  /**
   * Ordnet ein Bild einer Kategorie zu. Wie alle Datei-Operationen wird die
   * Zuordnung sofort gespeichert. Basis ist bewusst der zuletzt gespeicherte
   * Stand (nicht der Draft), damit ungespeicherte Texteingaben nicht
   * versehentlich mit persistiert werden — sie werden danach wieder draufgelegt.
   */
  const handleSetImageRole = async (file: DatasetFile, role: ImageRole) => {
    if (fileAction || saving) return;
    if (imageRoleOf(file) === role) return;

    const actionKey = `role:${file.file}`;
    setFileAction(actionKey);
    setError(null);
    try {
      const base = savedDatasetRef.current;
      const nextFiles = base.files.map((candidate) => {
        if (candidate.file !== file.file) return candidate;
        const parsed = parseImageCaption(candidate.caption);
        return { ...candidate, caption: encodeImageCaption(role, parsed.text) };
      });
      const updated = await window.multifile.updateDataset({ ...base, files: nextFiles });
      adoptFileOperationResult(updated);
    } catch (err) {
      setError(t('errors.imageRoleSave', { error: errorMessage(err) }));
    } finally {
      setFileAction(null);
    }
  };

  const handleSave = () => {
    if (!saving) void persistDraft(true);
  };

  const labelFor = (field: FormFieldDef) => (field.required ? `${field.label} *` : field.label);

  const renderTextField = (field: FormFieldDef, index: number) => {
    const value = textValueForKey(draft, field.key);
    const placeholder = field.hint || t('entryForm.enterValue', { label: field.label });

    return (
      <Field key={`${field.key}-${index}`} label={labelFor(field)} hint={field.hint}>
        {field.kind === 'longtext' ? (
          <textarea
            className="textarea"
            rows={7}
            value={value}
            aria-required={field.required || undefined}
            onChange={(event) => patchTextField(field.key, event.target.value)}
            placeholder={placeholder}
          />
        ) : (
          <input
            className="input"
            value={value}
            aria-required={field.required || undefined}
            onChange={(event) => patchTextField(field.key, event.target.value)}
            placeholder={placeholder}
          />
        )}
      </Field>
    );
  };

  const renderTagsField = (field: FormFieldDef, index: number) => (
    <Field
      key={`${field.key}-${index}`}
      label={labelFor(field)}
      hint={field.hint ?? t('entryForm.tags.hint')}
    >
      {draft.tags.length > 0 ? (
        <div className="tag-list mb-8">
          {draft.tags.map((tag, indexInList) => (
            <span className="tag-chip" key={`${tag}-${indexInList}`}>
              {tag}
              <button type="button" aria-label={t('entryForm.tag.remove', { tag: tag })} onClick={() => removeTag(indexInList)}>
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <div className="faint mb-8">{t('entryForm.tags.empty')}</div>
      )}
      <input
        className="input"
        value={tagInput}
        aria-required={field.required || undefined}
        onChange={handleTagInputChange}
        onKeyDown={handleTagKeyDown}
        placeholder={t('entryForm.tags.placeholder')}
      />
    </Field>
  );

  const renderFileList = (files: DatasetFile[]) => {
    if (files.length === 0) return null;
    return (
      <div className="flex wrap gap-8 mt-8">
        {files.map((file) => (
          <span className="file-pill" key={file.file} title={t('entryForm.file.savedAs', { file: file.file })}>
            <span className="kind">{fileKindLabel(file.kind)}</span>
            <span>{file.originalName}</span>
            <button
              type="button"
              style={fileRemoveButtonStyle}
              aria-label={t('entryForm.file.remove', { name: file.originalName })}
              title={t('entryForm.file.removeTitle')}
              disabled={fileAction !== null || saving}
              onClick={() => void handleRemoveFile(file)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    );
  };

  const renderImageCard = (file: DatasetFile) => {
    const role = imageRoleOf(file);
    return (
      <div className="image-card" key={file.file}>
        <div className="image-thumb">
          <ImageThumb datasetId={draft.id} file={file} />
          <button
            type="button"
            className="image-card-remove"
            aria-label={t('entryForm.file.remove', { name: file.originalName })}
            title={t('entryForm.image.removeTitle')}
            disabled={fileAction !== null || saving}
            onClick={() => void handleRemoveFile(file)}
          >
            ×
          </button>
        </div>
        <div className="image-card-body">
          <div className="image-card-name" title={`${file.originalName} (gespeichert als ${file.file})`}>
            {file.originalName}
          </div>
          <select
            className="select image-card-select"
            value={role}
            aria-label={t('entryForm.image.categoryFor', { name: file.originalName })}
            disabled={fileAction !== null || saving}
            onChange={(event) => void handleSetImageRole(file, event.target.value as ImageRole)}
          >
            {IMAGE_ROLE_ORDER.map((option) => (
              <option key={option} value={option}>
                {imageRoleLabel(option)}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  };

  /**
   * Bilder werden als Kachelraster mit Vorschau gezeigt und nach ihrer
   * Kategorie gruppiert (Cover quer/hochkant, Galerie, Druckfoto). Alle vier
   * Gruppen sind immer sichtbar, sobald es Bilder gibt — so fehlt auf einen
   * Blick nichts, wenn eine Plattform bestimmte Bildarten verlangt.
   */
  const renderImagesField = (field: FormFieldDef, index: number) => {
    const files = filesForField(draft, field);
    const imageImportKey = 'import:image';

    const byRole = new Map<ImageRole, DatasetFile[]>();
    for (const role of IMAGE_ROLE_ORDER) byRole.set(role, []);
    for (const file of files) {
      byRole.get(imageRoleOf(file))?.push(file);
    }

    return (
      <Field
        key={`${field.key}-${index}`}
        label={labelFor(field)}
        hint={
          field.hint ??
          t('entryForm.images.hint')
        }
      >
        <div className="flex wrap gap-8 mb-8">
          <button
            type="button"
            className="btn small"
            onClick={() => void handleImportFiles('image')}
            disabled={fileAction !== null || saving}
          >
            {fileAction === imageImportKey && <Spinner />}
            {t('entryForm.images.add')}</button>
        </div>

        {files.length === 0 ? (
          <div className="faint">{t('entryForm.images.empty')}</div>
        ) : (
          <>
            {!imagePreviewAvailable() && (
              <div className="faint mb-8">
                {t('entryForm.images.previewPending')}</div>
            )}
            <div className="image-role-groups">
              {IMAGE_ROLE_ORDER.map((role) => {
                const roleFiles = byRole.get(role) ?? [];
                return (
                  <div className="image-role-group" key={role}>
                    <div className="image-role-group-header" title={imageRoleHint(role)}>
                      <span className="image-role-group-title">{imageRoleLabel(role)}</span>
                      <span className="image-role-group-count">
                        {roleFiles.length === 0
                          ? t('imageRole.none')
                          : tp('count.image', roleFiles.length)}
                      </span>
                    </div>
                    {roleFiles.length === 0 ? (
                      <div className="image-role-group-empty">
                        {t('entryForm.imageRole.assignHint', { hint: imageRoleHint(role) })}
                      </div>
                    ) : (
                      <div className="image-grid">{roleFiles.map((file) => renderImageCard(file))}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Field>
    );
  };

  const renderFileField = (field: FormFieldDef, index: number) => {
    const files = filesForField(draft, field);
    const modelImportKey = 'import:model';
    const gcodeImportKey = 'import:gcode';

    return (
      <Field
        key={`${field.key}-${index}`}
        label={labelFor(field)}
        hint={
          field.hint ?? t('entryForm.files.hint')
        }
      >
        <div className="flex wrap gap-8 mb-8">
          <button
            type="button"
            className="btn small"
            onClick={() => void handleImportFiles('model')}
            disabled={fileAction !== null || saving}
          >
            {fileAction === modelImportKey && <Spinner />}
            {t('entryForm.files.addModels')}</button>
          <button
            type="button"
            className="btn small"
            onClick={() => void handleImportFiles('gcode')}
            disabled={fileAction !== null || saving}
          >
            {fileAction === gcodeImportKey && <Spinner />}
            {t('entryForm.files.addPrintFiles')}</button>
        </div>

        {files.length === 0 ? (
          <div className="faint">{t('entryForm.files.empty')}</div>
        ) : (
          renderFileList(files)
        )}
      </Field>
    );
  };

  return (
    <div>
      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {form.fields.some((field) => field.required) && <div className="faint mb-8">{t('common.requiredLegend')}</div>}
      {form.fields.length === 0 && <div className="faint mb-8">{t('entryForm.emptyForm')}</div>}

      {form.fields.map((field, index) => {
        if (field.kind === 'text' || field.kind === 'longtext') return renderTextField(field, index);
        if (field.kind === 'tags') return renderTagsField(field, index);
        if (field.kind === 'images') return renderImagesField(field, index);
        return renderFileField(field, index);
      })}

      <div className="flex-center gap-8 mt-16 wrap">
        <button
          type="button"
          className="btn primary"
          onClick={handleSave}
          disabled={(form.fields.length > 0 && !hasUnsavedChanges) || saving}
          title={form.fields.length > 0 && !hasUnsavedChanges && !saving ? t('entryForm.saveNoChanges') : undefined}
        >
          {saving && <Spinner />}
          {saving ? 'Speichere…' : t('entryForm.save')}
        </button>
        {hasUnsavedChanges ? (
          <Badge color="amber">{t('common.unsaved')}</Badge>
        ) : (
          showSavedBadge && <Badge color="green">{t('common.saved')}</Badge>
        )}
      </div>
    </div>
  );
}
