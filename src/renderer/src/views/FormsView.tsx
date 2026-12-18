import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dataset, FormTemplate } from '@shared/types';
import type { ViewProps } from '../nav';
import { ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner } from '../components';
import { createDefaultFormFields, FormFieldsEditor, validateFormFields } from './FormDetail';
import { CreationImportButton } from './creationImport';
import { staticT as t, staticTp, useI18n, currentLocale } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fieldCountLabel(count: number): string {
  return staticTp('count.field', count);
}

function entryCountLabel(count: number): string {
  return staticTp('count.entry', count);
}

export function FormsView({ nav }: ViewProps) {
  const { t, tp, locale } = useI18n();
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createFields, setCreateFields] = useState(() => createDefaultFormFields());
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [formToDelete, setFormToDelete] = useState<FormTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      // listForms zuerst: Beim ersten Start werden alte Einträge dabei in ein
      // automatisch angelegtes Standard-Formular überführt.
      const formList = await window.multifile.listForms();
      const datasetList = await window.multifile.listDatasets();
      setForms(formList);
      setDatasets(datasetList);
    } catch (err) {
      setError(t('errors.formsLoad', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const entryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of datasets) {
      if (!entry.formId) continue;
      counts[entry.formId] = (counts[entry.formId] ?? 0) + 1;
    }
    return counts;
  }, [datasets]);

  const sortedForms = useMemo(
    () => [...forms].sort((a, b) => a.name.localeCompare(b.name, currentLocale())),
    [forms],
  );

  const openCreateModal = () => {
    setCreateName('');
    setCreateDescription('');
    setCreateFields(createDefaultFormFields());
    setCreateError(null);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (creating) return;

    if (!createName.trim()) {
      setCreateError(t('validation.formNameRequired'));
      return;
    }
    const fieldsError = validateFormFields(createFields);
    if (fieldsError) {
      setCreateError(fieldsError);
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const description = createDescription.trim();
      await window.multifile.createForm({
        name: createName.trim(),
        description: description ? description : undefined,
        fields: createFields,
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setCreateError(t('errors.formCreate', { error: errorMessage(err) }));
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteForm = async () => {
    const target = formToDelete;
    if (!target || deleting) return;

    setDeleting(true);
    setError(null);
    try {
      await window.multifile.deleteForm(target.id);
      setForms((current) => current.filter((form) => form.id !== target.id));
      setFormToDelete(null);
    } catch (err) {
      setFormToDelete(null);
      // Der wichtige Fall: Das Backend verweigert das Löschen, solange noch
      // gespeicherte Einträge mit diesem Formular verknüpft sind.
      setError(t('errors.formDelete', { error: errorMessage(err) }));
    } finally {
      setDeleting(false);
    }
  };

  const openForm = (form: FormTemplate) => {
    nav.go({ view: 'formDetail', formId: form.id });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.forms')}</div>
          <div className="page-subtitle">
            {t('forms.subtitle')}</div>
        </div>
        <div className="actions">
          <CreationImportButton nav={nav} onError={setError} onImported={() => void load()} />
          <button type="button" className="btn primary" onClick={openCreateModal}>
            {t('forms.new')}</button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner />
          <span className="muted">{t('forms.loading')}</span>
        </div>
      ) : sortedForms.length === 0 ? (
        <EmptyState
          icon="📋"
          title={t('forms.empty.title')}
          text={t('forms.empty.text')}
          action={
            <button type="button" className="btn primary" onClick={openCreateModal}>
              {t('forms.empty.action')}</button>
          }
        />
      ) : (
        <div className="grid-2">
          {sortedForms.map((form) => {
            const entries = entryCounts[form.id] ?? 0;
            return (
              <article
                key={form.id}
                className="card hoverable"
                role="button"
                tabIndex={0}
                onClick={() => openForm(form)}
                onKeyDown={(event) => {
                  if (event.currentTarget === event.target && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    openForm(form);
                  }
                }}
              >
                <div className="card-header">
                  <div>
                    <div className="card-title">{form.name}</div>
                    <div className="card-meta">
                      {fieldCountLabel(form.fields.length)} · {entryCountLabel(entries)}
                    </div>
                    {form.description?.trim() && <div className="card-meta">{form.description}</div>}
                  </div>
                  <div className="card-actions">
                    <button
                      type="button"
                      className="btn small"
                      onClick={(event) => {
                        event.stopPropagation();
                        openForm(form);
                      }}
                    >
                      {t('common.open')}</button>
                    <button
                      type="button"
                      className="btn small danger"
                      onClick={(event) => {
                        event.stopPropagation();
                        setFormToDelete(form);
                      }}
                    >
                      {t('common.delete')}</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {createOpen && (
        <Modal
          title={t('forms.create.title')}
          wide
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          footer={
            <>
              <button type="button" className="btn ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
                {t('common.cancel')}</button>
              <button type="button" className="btn primary" onClick={() => void submitCreate()} disabled={creating}>
                {creating && <Spinner />}
                {creating ? t('common.creating') : t('forms.create.action')}
              </button>
            </>
          }
        >
          {createError && <ErrorBox message={createError} onClose={() => setCreateError(null)} />}
          <Field label={t('forms.name')}>
            <input
              className="input"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              placeholder={t('forms.name.placeholder')}
              autoFocus
            />
          </Field>
          <Field
            label={t('forms.description')}
            hint={t('forms.description.hint')}
          >
            <textarea
              className="textarea"
              rows={3}
              value={createDescription}
              onChange={(event) => setCreateDescription(event.target.value)}
              placeholder={t('forms.description.placeholder')}
            />
          </Field>
          <hr className="divider" />
          <FormFieldsEditor fields={createFields} onChange={setCreateFields} disabled={creating} />
        </Modal>
      )}

      {formToDelete && (
        <ConfirmDialog
          title={t('forms.delete.title')}
          message={t('confirm.deleteForm', { name: formToDelete.name })}
          confirmLabel={deleting ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteForm()}
          onCancel={() => setFormToDelete(null)}
        />
      )}
    </div>
  );
}
