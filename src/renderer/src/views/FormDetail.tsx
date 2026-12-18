import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CreationExportResult, Dataset, DatasetFile, FormFieldDef, FormTemplate } from '@shared/types';
import { STANDARD_FORM_FIELDS } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Notice, Spinner } from '../components';
import { clearDirtyGuard, setDirtyGuard } from '../dirtyGuard';
import { IMAGE_ROLE_ORDER, imageRoleOf, imageRoleShortLabel } from './EntryForm';
import type { ImageRole } from './EntryForm';
import { staticT as t, staticTp, useI18n, currentLocale } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString(currentLocale());
}

function fieldCountLabel(count: number): string {
  return staticTp('count.field', count);
}

function entryCountLabel(count: number): string {
  return staticTp('count.entry', count);
}

function fileCountLabel(count: number): string {
  return staticTp('count.file', count);
}

function tagCountLabel(count: number): string {
  return staticTp('count.tag', count);
}

/**
 * Kompakte Übersicht der Bild-Kategorien eines Eintrags als Badges,
 * z. B. „Cover quer ×1 · Galerie ×3“. Nichts wird gezeigt, wenn der
 * Eintrag keine Bilder hat.
 */
function ImageRoleBadges({ files }: { files: DatasetFile[] }) {
  const { t, tp, locale } = useI18n();
  const counts = new Map<ImageRole, number>();
  for (const file of files) {
    if (file.kind !== 'image') continue;
    const role = imageRoleOf(file);
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  if (counts.size === 0) return null;

  return (
    <div className="flex wrap gap-4 mt-8">
      {IMAGE_ROLE_ORDER.filter((role) => counts.has(role)).map((role) => (
        <Badge key={role} color="blue">
          {imageRoleShortLabel(role)} ×{counts.get(role)}
        </Badge>
      ))}
    </div>
  );
}

function formSnapshot(form: FormTemplate): string {
  return JSON.stringify({
    name: form.name,
    description: form.description ?? '',
    fields: form.fields,
  });
}

function isCustomField(field: FormFieldDef): boolean {
  return field.key.startsWith('custom:');
}

function fieldDescription(field: FormFieldDef): string {
  if (isCustomField(field)) return t('fields.description.custom');
  switch (field.key) {
    case 'title':
      return t('fields.description.title');
    case 'shortDescription':
      return t('fields.description.shortDescription');
    case 'description':
      return t('fields.description.description');
    case 'tags':
      return t('fields.description.tags');
    case 'images':
      return t('fields.description.images');
    case 'files':
      return t('fields.description.files');
    default:
      return t('fields.description.default');
  }
}

/** Startauswahl für neue Formulare: alle Standardfelder, Titel ist Pflicht. */
export function createDefaultFormFields(): FormFieldDef[] {
  return STANDARD_FORM_FIELDS.map((field) => ({
    ...field,
    required: field.key === 'title',
  }));
}

/** Gemeinsame Prüfung für Erstellen und Bearbeiten von Formularen. */
export function validateFormFields(fields: FormFieldDef[]): string | null {
  // Eine leere Feldliste ist bewusst erlaubt: Solche Formulare tragen keine
  // Daten bei und eignen sich für reine Klick-/Check-in-Abläufe.
  const seenKeys = new Set<string>();
  const seenLabels = new Set<string>();
  for (const field of fields) {
    const key = field.key.trim().toLowerCase();
    const label = field.label.trim().toLowerCase();
    if (!key) return t('validation.incompleteField');
    if (!label) return t('validation.fieldNeedsName');
    if (seenKeys.has(key)) return t('validation.duplicateField', { name: field.label });
    if (seenLabels.has(label)) return t('validation.duplicateFieldName', { name: field.label });
    seenKeys.add(key);
    seenLabels.add(label);

    if (field.key.startsWith('custom:') && field.key.slice('custom:'.length).trim().length === 0) {
      return t('validation.customFieldNoName');
    }
  }

  return null;
}

/**
 * Wiederverwendbarer Editor für die Feld-Auswahl eines Formulars.
 * Er wird sowohl im Anlegen-Dialog als auch in der Detailansicht benutzt.
 */
export function FormFieldsEditor(props: {
  fields: FormFieldDef[];
  onChange: (fields: FormFieldDef[]) => void;
  disabled?: boolean;
}) {
  const { t, tp, locale } = useI18n();
  const [customName, setCustomName] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const disabled = props.disabled ?? false;

  const selectedKeys = new Set(props.fields.map((field) => field.key));
  const unusedStandardFields = STANDARD_FORM_FIELDS.filter((field) => !selectedKeys.has(field.key));

  const patchField = (index: number, patch: Partial<FormFieldDef>) => {
    props.onChange(props.fields.map((field, fieldIndex) => (fieldIndex === index ? { ...field, ...patch } : field)));
  };

  const removeField = (index: number) => {
    props.onChange(props.fields.filter((_, fieldIndex) => fieldIndex !== index));
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= props.fields.length) return;
    const next = [...props.fields];
    const [field] = next.splice(index, 1);
    next.splice(target, 0, field);
    props.onChange(next);
  };

  const addStandardField = (key: string) => {
    const standard = STANDARD_FORM_FIELDS.find((field) => field.key === key);
    if (!standard || selectedKeys.has(key)) return;
    props.onChange([
      ...props.fields,
      {
        ...standard,
        required: key === 'title',
      },
    ]);
  };

  const addCustomField = () => {
    if (disabled) return;
    const name = customName.trim().replace(/\s+/g, ' ');
    if (!name) {
      setCustomError(t('validation.customNameRequired'));
      return;
    }

    const key = `custom:${name}`;
    if (props.fields.some((field) => field.key.toLowerCase() === key.toLowerCase())) {
      setCustomError(t('validation.duplicateFieldName', { name }));
      return;
    }
    if (props.fields.some((field) => field.label.trim().toLowerCase() === name.toLowerCase())) {
      setCustomError(t('validation.duplicateFieldName', { name: name }));
      return;
    }

    props.onChange([
      ...props.fields,
      {
        key,
        kind: 'text',
        label: name,
        required: false,
      },
    ]);
    setCustomName('');
    setCustomError(null);
  };

  return (
    <div>
      <div className="faint mb-8">
        {t('formDetail.fields.intro')}</div>

      {props.fields.length === 0 ? (
        <div className="notice-box warning mb-8" role="note">{t('formDetail.fields.empty')}</div>
      ) : (
        <div className="step-list mb-8">
          {props.fields.map((field, index) => (
            <div className="step-item" key={field.key}>
              <label className="flex-center gap-8" title={t('formDetail.fields.removeHint')}>
                <input
                  type="checkbox"
                  checked
                  disabled={disabled}
                  aria-label={t('formDetail.fields.use', { label: field.label })}
                  onChange={(event) => {
                    if (!event.target.checked) removeField(index);
                  }}
                />
              </label>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="flex-center gap-8 wrap">
                  <strong>{field.label}</strong>
                  {field.required && <Badge color="amber">{t('common.requiredField')}</Badge>}
                  {isCustomField(field) && <Badge>{t('fields.customBadge')}</Badge>}
                </div>
                <div className="faint">{fieldDescription(field)}</div>
              </div>
              <label className="flex-center gap-4 faint">
                <input
                  type="checkbox"
                  checked={!!field.required}
                  disabled={disabled}
                  onChange={(event) => patchField(index, { required: event.target.checked })}
                />
                {t('common.requiredField')}</label>
              <div className="step-actions">
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() => moveField(index, -1)}
                  disabled={disabled || index === 0}
                  title={t('formDetail.fields.moveUpTitle')}
                  aria-label={t('formDetail.fields.moveUp', { label: field.label })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() => moveField(index, 1)}
                  disabled={disabled || index === props.fields.length - 1}
                  title={t('formDetail.fields.moveDownTitle')}
                  aria-label={t('formDetail.fields.moveDown', { label: field.label })}
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {unusedStandardFields.length > 0 && (
        <div className="mt-16">
          <div className="faint mb-8">{t('formDetail.fields.addStandard')}</div>
          <div className="flex wrap gap-12">
            {unusedStandardFields.map((field) => (
              <label className="flex-center gap-4" key={field.key}>
                <input
                  type="checkbox"
                  checked={false}
                  disabled={disabled}
                  onChange={(event) => {
                    if (event.target.checked) addStandardField(field.key);
                  }}
                />
                {field.label}
              </label>
            ))}
          </div>
        </div>
      )}

      <hr className="divider" />

      <Field
        label={t('formDetail.custom.addLabel')}
        hint={t('formDetail.custom.hint')}
      >
        <div className="flex gap-8">
          <input
            className="input"
            value={customName}
            disabled={disabled}
            onChange={(event) => {
              setCustomName(event.target.value);
              setCustomError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addCustomField();
              }
            }}
            placeholder={t('formDetail.custom.placeholder')}
          />
          <button
            type="button"
            className="btn"
            onClick={addCustomField}
            disabled={disabled || customName.trim().length === 0}
          >
            {t('formDetail.custom.add')}</button>
        </div>
        {customError && (
          <div className="faint mt-8" style={{ color: 'var(--red)' }}>
            {customError}
          </div>
        )}
      </Field>
    </div>
  );
}

export function FormDetail({ nav, formId }: ViewProps & { formId: string }) {
  const { t, tp, locale } = useI18n();
  const [savedForm, setSavedForm] = useState<FormTemplate | null>(null);
  const [draft, setDraft] = useState<FormTemplate | null>(null);
  const [entries, setEntries] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSavedBadge, setShowSavedBadge] = useState(false);
  const [creatingEntry, setCreatingEntry] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState<Dataset | null>(null);
  const [deletingEntry, setDeletingEntry] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<CreationExportResult | null>(null);

  const savedBadgeTimer = useRef<number | null>(null);
  const draftRef = useRef<FormTemplate | null>(null);
  const dirtyRef = useRef(false);

  useLayoutEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setSavedForm(null);
      setDraft(null);
      setEntries([]);
      setShowSavedBadge(false);

      try {
        // listForms zuerst: Dort läuft auch die Migration alter Einträge in ein Standard-Formular.
        const forms = await window.multifile.listForms();
        const form = forms.find((candidate) => candidate.id === formId) ?? null;
        const datasets = await window.multifile.listDatasets();
        if (cancelled) return;

        if (!form) {
          setError(t('formDetail.notFound.error'));
        } else {
          setSavedForm(form);
          setDraft(form);
          setEntries(datasets.filter((entry) => entry.formId === formId));
        }
      } catch (err) {
        if (!cancelled) setError(t('errors.formLoad', { error: errorMessage(err) }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [formId]);

  useEffect(() => {
    return () => {
      if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    };
  }, []);

  const dirty = useMemo(() => {
    if (!savedForm || !draft) return false;
    return formSnapshot(savedForm) !== formSnapshot(draft);
  }, [savedForm, draft]);

  useLayoutEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    setDirtyGuard(() => dirtyRef.current);
    return () => clearDirtyGuard();
  }, []);

  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [entries],
  );

  const flashSavedBadge = () => {
    setShowSavedBadge(true);
    if (savedBadgeTimer.current !== null) window.clearTimeout(savedBadgeTimer.current);
    savedBadgeTimer.current = window.setTimeout(() => {
      setShowSavedBadge(false);
      savedBadgeTimer.current = null;
    }, 2000);
  };

  const patchDraft = (patch: Partial<Pick<FormTemplate, 'name' | 'description' | 'fields'>>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  };

  const saveForm = async () => {
    const current = draftRef.current ?? draft;
    if (!current || saving || !dirty) return;

    if (!current.name.trim()) {
      setError(t('validation.formNameRequired'));
      return;
    }
    const fieldsError = validateFormFields(current.fields);
    if (fieldsError) {
      setError(fieldsError);
      return;
    }

    const description = current.description?.trim();
    const formToSave: FormTemplate = {
      ...current,
      name: current.name.trim(),
      description: description ? description : undefined,
    };
    const snapshotAtSaveStart = formSnapshot(formToSave);

    setSaving(true);
    setError(null);
    try {
      const updated = await window.multifile.updateForm(formToSave);
      const latestDraft = draftRef.current;
      const changedDuringSave = latestDraft !== null && formSnapshot(latestDraft) !== snapshotAtSaveStart;

      setSavedForm(updated);
      if (!changedDuringSave) {
        setDraft(updated);
      }
      flashSavedBadge();
    } catch (err) {
      setError(t('errors.formSave', { error: errorMessage(err) }));
    } finally {
      setSaving(false);
    }
  };

  const createEntry = async () => {
    const form = savedForm;
    if (!form || creatingEntry || dirty) return;

    setCreatingEntry(true);
    setError(null);
    try {
      const created = await window.multifile.createDataset({
        formId: form.id,
        title: t('formDetail.newEntryTitle'),
        description: '',
        tags: [],
        files: [],
        customFields: {},
      });

      // Der Main-Prozess akzeptiert formId derzeit noch nicht direkt beim Anlegen.
      // Darum wird sie hier mit einem sofortigen Update zuverlässig verknüpft.
      let linked = created;
      try {
        if (linked.formId !== form.id) {
          linked = await window.multifile.updateDataset({ ...linked, formId: form.id });
        }
      } catch (linkError) {
        setError(
          t('errors.entryLink', { error: errorMessage(linkError) }),
        );
        return;
      }

      nav.go({ view: 'entryEditor', formId: form.id, datasetId: linked.id });
    } catch (err) {
      setError(t('errors.entryCreate', { error: errorMessage(err) }));
    } finally {
      setCreatingEntry(false);
    }
  };

  const confirmDeleteEntry = async () => {
    const target = entryToDelete;
    if (!target || deletingEntry) return;

    setDeletingEntry(true);
    setError(null);
    try {
      await window.multifile.deleteDataset(target.id);
      setEntries((current) => current.filter((entry) => entry.id !== target.id));
      setEntryToDelete(null);
    } catch (err) {
      setEntryToDelete(null);
      setError(t('errors.entryDelete', { error: errorMessage(err) }));
    } finally {
      setDeletingEntry(false);
    }
  };

  // Der Export liest immer den gespeicherten Stand im Backend — darum ist er
  // bei ungespeicherten Änderungen gesperrt, genau wie das Anlegen von Einträgen.
  const handleExport = async () => {
    if (exporting || dirty) return;
    setExporting(true);
    setError(null);
    setExportResult(null);
    try {
      const result = await window.multifile.exportForm(formId);
      // null = Nutzer hat den Speicherdialog abgebrochen.
      if (result) setExportResult(result);
    } catch (err) {
      setError(t('share.exportFailed', { error: errorMessage(err) }));
    } finally {
      setExporting(false);
    }
  };

  const backButton = (
    <button type="button" className="btn ghost mb-16" onClick={() => nav.goBack()}>
      {t('common.back')}</button>
  );

  if (loading) {
    return (
      <div>
        {backButton}
        <div className="card flex-center gap-8">
          <Spinner />
          <span className="muted">{t('formDetail.loading')}</span>
        </div>
      </div>
    );
  }

  if (!draft) {
    return (
      <div>
        {backButton}
        {error && <ErrorBox message={error} onClose={() => setError(null)} />}
        <EmptyState
          icon="📋"
          title={t('formDetail.notFound.title')}
          text={t('formDetail.notFound.text')}
          action={
            <button type="button" className="btn" onClick={() => nav.go({ view: 'forms' })}>
              {t('formDetail.notFound.action')}</button>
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
          <div className="flex-center gap-8 wrap">
            <div className="page-title">{draft.name.trim() || t('formDetail.unnamed')}</div>
            {dirty ? (
              <Badge color="amber">{t('common.unsaved')}</Badge>
            ) : (
              showSavedBadge && <Badge color="green">{t('common.saved')}</Badge>
            )}
          </div>
          <div className="page-subtitle">
            {fieldCountLabel(draft.fields.length)} · {entryCountLabel(entries.length)} · {t('common.lastChanged', { date: formatDate(draft.updatedAt) })}
          </div>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn"
            onClick={() => void handleExport()}
            disabled={exporting || dirty}
            title={dirty ? t('formDetail.saveBeforeEntryTitle') : t('share.exportFormHint')}
          >
            {exporting && <Spinner />}
            {exporting ? t('share.exporting') : t('share.export')}</button>
          <button type="button" className="btn primary" onClick={() => void saveForm()} disabled={!dirty || saving}>
            {saving && <Spinner />}
            {saving ? 'Speichere…' : t('formDetail.save')}
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {exportResult && (
        <Notice kind="success" onClose={() => setExportResult(null)}>
          {t('share.exported', { name: savedForm?.name ?? draft.name, file: exportResult.filePath })}
        </Notice>
      )}

      <div className="card">
        <div className="card-header mb-16">
          <div>
            <div className="card-title">{t('formDetail.edit.title')}</div>
            <div className="card-meta">{t('formDetail.edit.subtitle')}</div>
          </div>
        </div>

        <Field label={t('forms.name')}>
          <input
            className="input"
            value={draft.name}
            onChange={(event) => patchDraft({ name: event.target.value })}
            placeholder={t('forms.name.placeholder')}
          />
        </Field>

        <Field
          label={t('forms.description')}
          hint={t('forms.description.hint')}
        >
          <textarea
            className="textarea"
            rows={3}
            value={draft.description ?? ''}
            onChange={(event) => patchDraft({ description: event.target.value })}
            placeholder={t('forms.description.placeholder')}
          />
        </Field>

        <hr className="divider" />

        <FormFieldsEditor fields={draft.fields} onChange={(fields) => patchDraft({ fields })} disabled={saving} />
      </div>

      <div className="flex-between mt-24 mb-8 wrap gap-8">
        <h3 className="section-title" style={{ margin: 0 }}>
          {t('dashboard.stats.entries')}</h3>
        <button
          type="button"
          className="btn primary"
          onClick={() => void createEntry()}
          disabled={creatingEntry || dirty}
          title={dirty ? t('formDetail.saveBeforeEntryTitle') : undefined}
        >
          {creatingEntry && <Spinner />}
          {t('formDetail.newEntry')}</button>
      </div>
      {dirty && (
        <div className="faint mb-8">{t('formDetail.saveBeforeEntry')}</div>
      )}

      {sortedEntries.length === 0 ? (
        <EmptyState
          icon="📝"
          title={t('formDetail.noEntries.title')}
          text={t('formDetail.noEntries.text')}
          action={
            <button
              type="button"
              className="btn primary"
              onClick={() => void createEntry()}
              disabled={creatingEntry || dirty}
            >
              {creatingEntry && <Spinner />}
              {t('formDetail.noEntries.action')}</button>
          }
        />
      ) : (
        sortedEntries.map((entry) => (
          <div className="card" key={entry.id}>
            <div className="card-header">
              <div>
                <div className="card-title">{entry.title.trim() || t('common.noTitle')}</div>
                <div className="card-meta">
                  {t('common.lastChanged', { date: formatDate(entry.updatedAt) })} · {fileCountLabel(entry.files.length)} ·{' '}
                  {tagCountLabel(entry.tags.length)}
                </div>
                <ImageRoleBadges files={entry.files} />
              </div>
              <div className="card-actions">
                <button
                  type="button"
                  className="btn small"
                  onClick={() => nav.go({ view: 'entryEditor', formId, datasetId: entry.id })}
                >
                  {t('common.edit')}</button>
                <button type="button" className="btn small danger" onClick={() => setEntryToDelete(entry)}>
                  {t('common.delete')}</button>
              </div>
            </div>
          </div>
        ))
      )}

      {entryToDelete && (
        <ConfirmDialog
          title={t('formDetail.deleteEntry.title')}
          message={t('confirm.deleteEntry', { name: entryToDelete.title.trim() || 'Ohne Titel' })}
          confirmLabel={deletingEntry ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteEntry()}
          onCancel={() => setEntryToDelete(null)}
        />
      )}
    </div>
  );
}
