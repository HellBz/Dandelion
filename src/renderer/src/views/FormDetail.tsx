import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, DatasetFile, FormFieldDef, FormTemplate } from '@shared/types';
import { STANDARD_FORM_FIELDS } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Spinner } from '../components';
import { clearDirtyGuard, setDirtyGuard } from '../dirtyGuard';
import { IMAGE_ROLE_ORDER, IMAGE_ROLE_SHORT_LABELS, imageRoleOf } from './EntryForm';
import type { ImageRole } from './EntryForm';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('de-DE');
}

function fieldCountLabel(count: number): string {
  return count === 1 ? '1 Feld' : `${count} Felder`;
}

function entryCountLabel(count: number): string {
  return count === 1 ? '1 gespeicherter Eintrag' : `${count} gespeicherte Einträge`;
}

function fileCountLabel(count: number): string {
  return count === 1 ? '1 Datei' : `${count} Dateien`;
}

function tagCountLabel(count: number): string {
  return count === 1 ? '1 Tag' : `${count} Tags`;
}

/**
 * Kompakte Übersicht der Bild-Kategorien eines Eintrags als Badges,
 * z. B. „Cover quer ×1 · Galerie ×3“. Nichts wird gezeigt, wenn der
 * Eintrag keine Bilder hat.
 */
function ImageRoleBadges({ files }: { files: DatasetFile[] }) {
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
          {IMAGE_ROLE_SHORT_LABELS[role]} ×{counts.get(role)}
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
  if (isCustomField(field)) return 'Eigenes einzeiliges Textfeld';
  switch (field.key) {
    case 'title':
      return 'Der Name oder Titel des Eintrags';
    case 'shortDescription':
      return 'Eine kurze Zusammenfassung für Listen und Vorschauen';
    case 'description':
      return 'Ein ausführlicher Beschreibungstext';
    case 'tags':
      return 'Schlagworte, zum Beispiel „Halterung“ oder „Weihnachten“';
    case 'images':
      return 'Bilder für Vorschauen und Galerien';
    case 'files':
      return '3D-Modelle, Druckdateien und sonstige Dateien';
    default:
      return 'Feld aus der Standard-Auswahl';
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
  if (fields.length === 0) {
    return 'Bitte wähle mindestens ein Feld für das Formular aus.';
  }

  const seenKeys = new Set<string>();
  const seenLabels = new Set<string>();
  for (const field of fields) {
    const key = field.key.trim().toLowerCase();
    const label = field.label.trim().toLowerCase();
    if (!key) return 'Eines der Felder ist unvollständig. Bitte entferne es und lege es neu an.';
    if (!label) return 'Jedes Feld braucht einen Namen.';
    if (seenKeys.has(key)) return `Das Feld „${field.label}“ ist doppelt vorhanden.`;
    if (seenLabels.has(label)) return `Es gibt bereits ein Feld mit dem Namen „${field.label}“.`;
    seenKeys.add(key);
    seenLabels.add(label);

    if (field.key.startsWith('custom:') && field.key.slice('custom:'.length).trim().length === 0) {
      return 'Ein eigenes Feld hat keinen Namen. Bitte entferne es oder lege es erneut an.';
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
      setCustomError('Bitte gib zuerst einen Namen für das eigene Textfeld ein.');
      return;
    }

    const key = `custom:${name}`;
    if (props.fields.some((field) => field.key.toLowerCase() === key.toLowerCase())) {
      setCustomError(`Das eigene Feld „${name}“ ist bereits vorhanden.`);
      return;
    }
    if (props.fields.some((field) => field.label.trim().toLowerCase() === name.toLowerCase())) {
      setCustomError(`Es gibt bereits ein Feld mit dem Namen „${name}“.`);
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
        Lege fest, welche Felder dieses Formular hat. Mit den Pfeilen änderst du die Reihenfolge beim Ausfüllen.
      </div>

      {props.fields.length === 0 ? (
        <div className="faint mb-8">Noch keine Felder ausgewählt.</div>
      ) : (
        <div className="step-list mb-8">
          {props.fields.map((field, index) => (
            <div className="step-item" key={field.key}>
              <label className="flex-center gap-8" title="Häkchen entfernen, um dieses Feld aus dem Formular zu nehmen">
                <input
                  type="checkbox"
                  checked
                  disabled={disabled}
                  aria-label={`${field.label} im Formular verwenden`}
                  onChange={(event) => {
                    if (!event.target.checked) removeField(index);
                  }}
                />
              </label>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="flex-center gap-8 wrap">
                  <strong>{field.label}</strong>
                  {field.required && <Badge color="amber">Pflichtfeld</Badge>}
                  {isCustomField(field) && <Badge>Eigenes Textfeld</Badge>}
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
                Pflichtfeld
              </label>
              <div className="step-actions">
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() => moveField(index, -1)}
                  disabled={disabled || index === 0}
                  title="Feld nach oben verschieben"
                  aria-label={`${field.label} nach oben verschieben`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() => moveField(index, 1)}
                  disabled={disabled || index === props.fields.length - 1}
                  title="Feld nach unten verschieben"
                  aria-label={`${field.label} nach unten verschieben`}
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
          <div className="faint mb-8">Weitere Standardfelder hinzufügen</div>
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
        label="Eigenes Textfeld hinzufügen"
        hint="Zum Beispiel „Material“, „Druckzeit“ oder „Macher“. Das Feld erscheint beim Ausfüllen als normale Textzeile."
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
            placeholder="Name des eigenen Textfelds"
          />
          <button
            type="button"
            className="btn"
            onClick={addCustomField}
            disabled={disabled || customName.trim().length === 0}
          >
            + Hinzufügen
          </button>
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
          setError('Das Formular wurde nicht gefunden.');
        } else {
          setSavedForm(form);
          setDraft(form);
          setEntries(datasets.filter((entry) => entry.formId === formId));
        }
      } catch (err) {
        if (!cancelled) setError(`Das Formular konnte nicht geladen werden: ${errorMessage(err)}`);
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
      setError('Bitte gib dem Formular einen Namen.');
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
      setError(`Das Formular konnte nicht gespeichert werden: ${errorMessage(err)}`);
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
        title: 'Neuer Eintrag',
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
          `Der Eintrag wurde angelegt, konnte aber nicht mit dem Formular verknüpft werden: ${errorMessage(linkError)}`,
        );
        return;
      }

      nav.go({ view: 'entryEditor', formId: form.id, datasetId: linked.id });
    } catch (err) {
      setError(`Der Eintrag konnte nicht erstellt werden: ${errorMessage(err)}`);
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
      setError(`Der Eintrag konnte nicht gelöscht werden: ${errorMessage(err)}`);
    } finally {
      setDeletingEntry(false);
    }
  };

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
          <span className="muted">Formular wird geladen…</span>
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
          title="Formular nicht gefunden"
          text="Das angeforderte Formular existiert nicht mehr oder konnte nicht geladen werden."
          action={
            <button type="button" className="btn" onClick={() => nav.go({ view: 'forms' })}>
              Zur Formularübersicht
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
          <div className="flex-center gap-8 wrap">
            <div className="page-title">{draft.name.trim() || 'Formular ohne Namen'}</div>
            {dirty ? (
              <Badge color="amber">Ungespeichert</Badge>
            ) : (
              showSavedBadge && <Badge color="green">Gespeichert</Badge>
            )}
          </div>
          <div className="page-subtitle">
            {fieldCountLabel(draft.fields.length)} · {entryCountLabel(entries.length)} · Zuletzt geändert:{' '}
            {formatDate(draft.updatedAt)}
          </div>
        </div>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => void saveForm()} disabled={!dirty || saving}>
            {saving && <Spinner />}
            {saving ? 'Speichere…' : 'Formular speichern'}
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header mb-16">
          <div>
            <div className="card-title">Formular bearbeiten</div>
            <div className="card-meta">Name, Beschreibung und Felder dieser Vorlage</div>
          </div>
        </div>

        <Field label="Name des Formulars">
          <input
            className="input"
            value={draft.name}
            onChange={(event) => patchDraft({ name: event.target.value })}
            placeholder="z. B. 3D-Modell für Printables"
          />
        </Field>

        <Field
          label="Beschreibung (optional)"
          hint="Nur für dich zur Orientierung, zum Beispiel wofür dieses Formular gedacht ist."
        >
          <textarea
            className="textarea"
            rows={3}
            value={draft.description ?? ''}
            onChange={(event) => patchDraft({ description: event.target.value })}
            placeholder="Wofür benutzt du dieses Formular?"
          />
        </Field>

        <hr className="divider" />

        <FormFieldsEditor fields={draft.fields} onChange={(fields) => patchDraft({ fields })} disabled={saving} />
      </div>

      <div className="flex-between mt-24 mb-8 wrap gap-8">
        <h3 className="section-title" style={{ margin: 0 }}>
          Gespeicherte Einträge
        </h3>
        <button
          type="button"
          className="btn primary"
          onClick={() => void createEntry()}
          disabled={creatingEntry || dirty}
          title={dirty ? 'Speichere zuerst die Änderungen am Formular' : undefined}
        >
          {creatingEntry && <Spinner />}
          + Neuer Eintrag
        </button>
      </div>
      {dirty && (
        <div className="faint mb-8">Speichere zuerst die Änderungen am Formular, bevor du einen neuen Eintrag anlegst.</div>
      )}

      {sortedEntries.length === 0 ? (
        <EmptyState
          icon="📝"
          title="Noch keine Einträge"
          text="Lege einen Eintrag an und fülle dieses Formular aus. Danach kannst du den Eintrag beim Veröffentlichen verwenden."
          action={
            <button
              type="button"
              className="btn primary"
              onClick={() => void createEntry()}
              disabled={creatingEntry || dirty}
            >
              {creatingEntry && <Spinner />}
              Ersten Eintrag anlegen
            </button>
          }
        />
      ) : (
        sortedEntries.map((entry) => (
          <div className="card" key={entry.id}>
            <div className="card-header">
              <div>
                <div className="card-title">{entry.title.trim() || 'Ohne Titel'}</div>
                <div className="card-meta">
                  Zuletzt geändert: {formatDate(entry.updatedAt)} · {fileCountLabel(entry.files.length)} ·{' '}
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
                  Bearbeiten
                </button>
                <button type="button" className="btn small danger" onClick={() => setEntryToDelete(entry)}>
                  Löschen
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      {entryToDelete && (
        <ConfirmDialog
          title="Eintrag löschen"
          message={`Möchtest du den Eintrag „${entryToDelete.title.trim() || 'Ohne Titel'}“ wirklich löschen? Alle zugehörigen Dateien werden ebenfalls entfernt.`}
          confirmLabel={deletingEntry ? 'Lösche…' : 'Löschen'}
          danger
          onConfirm={() => void confirmDeleteEntry()}
          onCancel={() => setEntryToDelete(null)}
        />
      )}
    </div>
  );
}
