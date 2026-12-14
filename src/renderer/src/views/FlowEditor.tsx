import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Dataset,
  DatasetFieldKey,
  ElementRef,
  FileSource,
  Flow,
  PublishRun,
  RecorderEvent,
  RunStatus,
  Site,
  Step,
  StepType,
  ValueSource,
} from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner } from '../components';
import { describeStep, STEP_TYPE_LABELS } from '../stepUtils';
import { recorderEventsToSteps } from './recorderConvert';

/**
 * FlowEditor – zentraler Editor für einen Automatisierungs-Flow.
 * Die Datei enthält bewusst mehrere kleine interne Komponenten, damit die
 * komplexen Teilbereiche (Recorder, Schritte, Bearbeiten-Modal, Testlauf)
 * lesbar getrennt bleiben.
 */

const STEP_TYPES: StepType[] = [
  'navigate',
  'click',
  'type',
  'press',
  'upload',
  'select',
  'check',
  'waitFor',
  'wait',
  'captureUrl',
  'extractText',
  'assertText',
  'expectNavigation',
];

const STEP_TYPE_HINTS: Record<StepType, string> = {
  navigate: 'Eine URL direkt öffnen',
  click: 'Ein Element anklicken',
  type: 'Text in ein Feld eintragen',
  press: 'Eine Taste drücken',
  upload: 'Dateien in ein Upload-Feld legen',
  select: 'Eine Dropdown-Option wählen',
  check: 'Checkbox oder Radio setzen',
  waitFor: 'Auf ein Element warten',
  wait: 'Eine feste Zeit warten',
  captureUrl: 'Die aktuelle Adresse speichern',
  extractText: 'Text aus einem Element übernehmen',
  assertText: 'Prüfen, ob Text enthalten ist',
  expectNavigation: 'Auf einen Seitenwechsel warten',
};

const DATASET_FIELD_LABELS: Record<string, string> = {
  title: 'Titel',
  description: 'Beschreibung',
  shortDescription: 'Kurzbeschreibung',
  tags: 'Tags',
};

const PRESS_KEYS = ['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'Space'];

const RECORDER_KIND_LABELS: Record<RecorderEvent['kind'], string> = {
  click: 'Klick',
  type: 'Texteingabe',
  press: 'Tastendruck',
  upload: 'Upload',
  navigate: 'Navigation',
  select: 'Auswahl',
  check: 'Checkbox',
};

const TARGET_EDITOR_TYPES: StepType[] = [
  'click',
  'type',
  'press',
  'upload',
  'select',
  'check',
  'waitFor',
  'extractText',
  'assertText',
];

const REQUIRED_TARGET_TYPES: StepType[] = [
  'click',
  'type',
  'upload',
  'select',
  'check',
  'waitFor',
  'extractText',
  'assertText',
];

/* Kleine editorlokale Ergänzungen zum globalen Design-System. Die Präfixe
   vermeiden Kollisionen; die Hauptklassen kommen weiterhin aus styles.css. */
const FLOW_EDITOR_CSS = `
.fe-check-row, .fe-radio-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 7px 0;
  cursor: pointer;
  color: var(--text);
  font-size: 13px;
}
.fe-check-row input, .fe-radio-row input { margin-top: 2px; accent-color: var(--accent); }
.fe-check-row .fe-check-label, .fe-radio-row .fe-check-label { font-weight: 600; }
.fe-check-row .fe-check-hint, .fe-radio-row .fe-check-hint {
  display: block;
  margin-top: 2px;
  color: var(--text-faint);
  font-size: 12px;
  font-weight: 400;
}
.fe-rec-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--red);
  box-shadow: 0 0 0 rgba(241, 106, 106, 0.55);
  animation: fe-rec-pulse 1.35s infinite;
  flex-shrink: 0;
}
@keyframes fe-rec-pulse {
  0% { box-shadow: 0 0 0 0 rgba(241, 106, 106, 0.55); }
  70% { box-shadow: 0 0 0 11px rgba(241, 106, 106, 0); }
  100% { box-shadow: 0 0 0 0 rgba(241, 106, 106, 0); }
}
.fe-recording-banner {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid var(--red);
  background: var(--red-dim);
  border-radius: var(--radius-sm);
  margin-bottom: 12px;
}
.fe-step-type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.fe-step-type-choice {
  text-align: left;
  border: 1px solid var(--border);
  background: var(--bg-overlay);
  color: var(--text);
  border-radius: var(--radius-sm);
  padding: 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-family: inherit;
  transition: background 0.12s, border-color 0.12s;
}
.fe-step-type-choice:hover { background: var(--bg-hover); border-color: var(--border-strong); }
.fe-step-type-choice .step-type { align-self: flex-start; }
.fe-step-type-hint { color: var(--text-dim); font-size: 12px; }
.fe-target-ref {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 10px;
  background: var(--bg);
  margin-bottom: 8px;
}
.fe-picker-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--accent);
  font-size: 12px;
  margin-top: 8px;
}
.fe-inline-note { font-size: 12px; margin-top: 7px; color: var(--text-faint); }
.fe-step-flags { display: flex; gap: 4px; flex-shrink: 0; }
.fe-log-meta { color: var(--text-faint); margin-right: 7px; }
.fe-radio-group {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 10px;
  background: var(--bg);
}
.fe-test-header { cursor: pointer; user-select: none; }
.step-actions { flex-wrap: wrap; justify-content: flex-end; }
`;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function cloneStep(step: Step): Step {
  return JSON.parse(JSON.stringify(step)) as Step;
}

function emptyElementRef(): ElementRef {
  return { strategies: [] };
}

function targetOf(step: Step): ElementRef | undefined {
  return 'target' in step ? step.target : undefined;
}

function withTarget(step: Step, target: ElementRef): Step {
  if (!('target' in step)) return step;
  return { ...step, target } as Step;
}

function hasUsableTarget(target: ElementRef | undefined): target is ElementRef {
  return !!target && target.strategies.length > 0;
}

function createDefaultStep(type: StepType, startUrl: string): Step {
  const id = crypto.randomUUID();
  switch (type) {
    case 'navigate':
      return { id, type, url: startUrl };
    case 'click':
      return { id, type, target: emptyElementRef(), isSubmit: false };
    case 'type':
      return {
        id,
        type,
        target: emptyElementRef(),
        source: { kind: 'datasetField', field: 'title' },
        clearFirst: true,
      };
    case 'press':
      return { id, type, key: 'Enter' };
    case 'upload':
      return { id, type, target: emptyElementRef(), source: { kind: 'datasetFiles' } };
    case 'select':
      return { id, type, target: emptyElementRef(), source: { kind: 'fixed', value: '' } };
    case 'check':
      return { id, type, target: emptyElementRef(), checked: true };
    case 'waitFor':
      return { id, type, target: emptyElementRef(), timeoutMs: 10_000 };
    case 'wait':
      return { id, type, ms: 1000 };
    case 'captureUrl':
      return { id, type, resultKey: 'resultUrl' };
    case 'extractText':
      return { id, type, target: emptyElementRef(), resultKey: 'resultText' };
    case 'assertText':
      return {
        id,
        type,
        target: emptyElementRef(),
        source: { kind: 'datasetField', field: 'title' },
      };
    case 'expectNavigation':
      return { id, type, timeoutMs: 15_000 };
  }
}

function validateStep(step: Step): string | null {
  if (REQUIRED_TARGET_TYPES.includes(step.type) && !hasUsableTarget(targetOf(step))) {
    return 'Bitte wähle für diesen Schritt zuerst ein Zielelement mit dem Picker aus.';
  }
  if (step.type === 'navigate' && !step.url.trim()) return 'Die Navigations-URL darf nicht leer sein.';
  if (step.type === 'wait' && (!Number.isFinite(step.ms) || step.ms < 0)) {
    return 'Die Wartezeit muss eine positive Zahl sein.';
  }
  if ((step.type === 'captureUrl' || step.type === 'extractText') && !step.resultKey.trim()) {
    return 'Der Ergebnis-Schlüssel darf nicht leer sein.';
  }
  if (step.type === 'press' && !step.key.trim()) return 'Bitte wähle eine Taste aus.';
  if (step.type === 'assertText' && step.source.kind === 'prompt') {
    return 'Nutzereingaben werden für Textprüfungen nicht unterstützt. Bitte wähle ein Datensatz-Feld oder einen festen Text.';
  }
  return null;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('de-DE', { hour12: false });
}

function targetName(target: ElementRef | undefined): string {
  if (!target) return '';
  return target.label || target.textSnippet || target.strategies[0]?.value || target.tagName || '';
}

function describeRecorderEvent(ev: RecorderEvent): string {
  const t = targetName(ev.target);
  switch (ev.kind) {
    case 'navigate':
      return `Navigation zu ${ev.url ?? '(unbekannte URL)'}`;
    case 'click':
      return `Klick auf ${t || 'Element'}`;
    case 'type':
      return `Texteingabe in ${t || 'Feld'}: „${ev.value ?? ''}"`;
    case 'press':
      return `Taste ${ev.key ?? '?'}${t ? ` in ${t}` : ''}`;
    case 'upload':
      return `Upload über ${t || 'Dateifeld'}`;
    case 'select':
      return `Auswahl „${ev.value ?? ''}" in ${t || 'Dropdown'}`;
    case 'check':
      return `${t || 'Checkbox'} ${ev.value === 'true' ? 'aktiviert' : 'deaktiviert'}`;
  }
}

function runStatusMeta(status: RunStatus): { label: string; color?: 'green' | 'red' | 'amber' | 'blue' } {
  switch (status) {
    case 'pending':
      return { label: 'Wartet', color: 'blue' };
    case 'running':
      return { label: 'Läuft', color: 'blue' };
    case 'waiting_user':
      return { label: 'Wartet auf Eingabe', color: 'amber' };
    case 'success':
      return { label: 'Erfolgreich', color: 'green' };
    case 'error':
      return { label: 'Fehler', color: 'red' };
    case 'aborted':
      return { label: 'Abgebrochen', color: 'amber' };
  }
}

function isActiveRun(run: PublishRun | null): boolean {
  return !!run && (run.status === 'pending' || run.status === 'running' || run.status === 'waiting_user');
}

function CheckRow(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className="fe-check-row">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>
        <span className="fe-check-label">{props.label}</span>
        {props.hint && <span className="fe-check-hint">{props.hint}</span>}
      </span>
    </label>
  );
}

function RadioRow(props: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="fe-radio-row">
      <input type="radio" name={props.name} checked={props.checked} onChange={props.onChange} />
      <span>
        <span className="fe-check-label">{props.label}</span>
        {props.hint && <span className="fe-check-hint">{props.hint}</span>}
      </span>
    </label>
  );
}

function Notice(props: { kind: 'success' | 'warning' | 'info'; children: React.ReactNode }) {
  const color = props.kind === 'success' ? 'var(--green)' : props.kind === 'warning' ? 'var(--amber)' : 'var(--accent)';
  const bg = props.kind === 'success' ? 'var(--green-dim)' : props.kind === 'warning' ? 'var(--amber-dim)' : 'var(--accent-dim)';
  return (
    <div
      className="card"
      style={{ borderColor: color, background: bg, padding: '10px 12px', marginBottom: 12 }}
    >
      {props.children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wert- und Dateiquellen-Editoren
// ---------------------------------------------------------------------------

function DatasetFieldSourceEditor(props: {
  source: Extract<ValueSource, { kind: 'datasetField' }>;
  onChange: (source: ValueSource) => void;
}) {
  const { source } = props;
  const standardFields = ['title', 'description', 'shortDescription', 'tags'];
  const extraField = standardFields.includes(source.field) ? null : source.field;
  const transform = source.transform ?? {};

  const updateTransform = (patch: Partial<NonNullable<typeof source.transform>>) => {
    props.onChange({
      ...source,
      transform: { ...transform, ...patch },
    });
  };

  return (
    <div className="mt-8">
      <Field label="Datensatz-Feld">
        <select
          className="select"
          value={source.field}
          onChange={(e) => props.onChange({ ...source, field: e.target.value as DatasetFieldKey })}
        >
          <option value="title">{DATASET_FIELD_LABELS.title}</option>
          <option value="description">{DATASET_FIELD_LABELS.description}</option>
          <option value="shortDescription">{DATASET_FIELD_LABELS.shortDescription}</option>
          <option value="tags">{DATASET_FIELD_LABELS.tags}</option>
          {extraField && <option value={extraField}>{extraField.replace(/^custom:/, 'Eigenes Feld: ')}</option>}
        </select>
      </Field>

      {source.field === 'tags' && (
        <>
          <CheckRow
            checked={transform.hashtagPrefix ?? false}
            onChange={(checked) => updateTransform({ hashtagPrefix: checked })}
            label="# vor Tags setzen"
            hint="Aus „druck“ wird beispielsweise „#druck“."
          />
          <Field label="Tag-Einfügemodus">
            <select
              className="select"
              value={transform.tagMode ?? 'comma'}
              onChange={(e) => updateTransform({ tagMode: e.target.value as 'comma' | 'enter' | 'space' })}
            >
              <option value="comma">Kommagetrennt in einem Text</option>
              <option value="enter">Einzeln mit Enter bestätigen</option>
              <option value="space">Mit Leerzeichen trennen</option>
            </select>
          </Field>
        </>
      )}
    </div>
  );
}

function ValueSourceEditor(props: {
  source: ValueSource;
  onChange: (source: ValueSource) => void;
  allowPrompt?: boolean;
}) {
  const { source } = props;
  const allowPrompt = props.allowPrompt ?? true;

  const switchKind = (kind: ValueSource['kind']) => {
    if (kind === source.kind) return;
    if (kind === 'datasetField') {
      props.onChange({ kind: 'datasetField', field: 'title', transform: { tagMode: 'comma' } });
    } else if (kind === 'fixed') {
      props.onChange({ kind: 'fixed', value: '' });
    } else {
      props.onChange({ kind: 'prompt', promptLabel: 'Wert eingeben' });
    }
  };

  return (
    <div>
      <div className="fe-radio-group">
        <RadioRow
          name="value-source"
          checked={source.kind === 'datasetField'}
          onChange={() => switchKind('datasetField')}
          label="Datensatz-Feld"
          hint="Der Wert kommt beim Ausführen aus dem gewählten Datensatz."
        />
        <RadioRow
          name="value-source"
          checked={source.kind === 'fixed'}
          onChange={() => switchKind('fixed')}
          label="Fester Text"
          hint="Dieser Text wird bei jedem Lauf unverändert eingetragen."
        />
        {allowPrompt && (
          <RadioRow
            name="value-source"
            checked={source.kind === 'prompt'}
            onChange={() => switchKind('prompt')}
            label="Nutzereingabe"
            hint="Während des Laufs erscheint eine Eingabeaufforderung."
          />
        )}
      </div>

      {source.kind === 'datasetField' && <DatasetFieldSourceEditor source={source} onChange={props.onChange} />}

      {source.kind === 'fixed' && (
        <div className="mt-8">
          <Field label="Fester Text">
            <textarea
              className="textarea"
              value={source.value}
              onChange={(e) => props.onChange({ ...source, value: e.target.value })}
              placeholder="Text, der eingetragen oder ausgewählt werden soll"
            />
          </Field>
        </div>
      )}

      {source.kind === 'prompt' && (
        <div className="mt-8">
          <Field label="Beschriftung der Eingabeaufforderung">
            <input
              className="input"
              value={source.promptLabel}
              onChange={(e) => props.onChange({ ...source, promptLabel: e.target.value })}
              placeholder="z. B. Angebotspreis eingeben"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function FileSourceEditor(props: {
  source: FileSource;
  onChange: (source: FileSource) => void;
}) {
  return (
    <div className="fe-radio-group">
      <RadioRow
        name="file-source"
        checked={props.source.kind === 'datasetImages'}
        onChange={() => props.onChange({ kind: 'datasetImages' })}
        label="Bilder des Datensatzes"
        hint="Alle Dateien mit der Art „Bild“ werden hochgeladen."
      />
      <RadioRow
        name="file-source"
        checked={props.source.kind === 'datasetFiles'}
        onChange={() => props.onChange({ kind: 'datasetFiles' })}
        label="Dateien des Datensatzes"
        hint="Alle Nicht-Bild-Dateien wie Modelle, G-Code oder sonstige Dateien werden hochgeladen."
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schritt bearbeiten
// ---------------------------------------------------------------------------

function StepEditModal(props: {
  step: Step;
  isNew: boolean;
  siteId: string;
  startUrl: string;
  onClose: () => void;
  onSave: (step: Step) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Step>(() => cloneStep(props.step));
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerMessage, setPickerMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const patchDraft = (patch: Record<string, unknown>) => {
    setDraft((prev) => ({ ...prev, ...patch }) as Step);
  };

  const supportsTarget = TARGET_EDITOR_TYPES.includes(draft.type);
  const target = targetOf(draft);
  const missingRequiredTarget =
    REQUIRED_TARGET_TYPES.includes(draft.type) && !hasUsableTarget(target);

  const pickTarget = async () => {
    setPickerBusy(true);
    setPickerMessage(null);
    setLocalError(null);
    try {
      const ref = await window.multifile.pickElement(props.siteId, props.startUrl);
      if (ref) {
        setDraft((prev) => withTarget(prev, ref));
        setPickerMessage('Element übernommen.');
      } else {
        setPickerMessage('Keine Auswahl getroffen – der Picker wurde abgebrochen oder ist abgelaufen.');
      }
    } catch (err) {
      setPickerMessage(`Picker fehlgeschlagen: ${errorText(err)}`);
    } finally {
      setPickerBusy(false);
    }
  };

  const save = async () => {
    const validation = validateStep(draft);
    if (validation) {
      setLocalError(validation);
      return;
    }
    setSaving(true);
    setLocalError(null);
    try {
      const ok = await props.onSave(draft);
      if (ok) {
        props.onClose();
      } else {
        setLocalError('Der Schritt konnte nicht gespeichert werden. Bitte versuche es erneut.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`${props.isNew ? 'Neuer Schritt' : 'Schritt bearbeiten'}: ${STEP_TYPE_LABELS[draft.type]}`}
      onClose={props.onClose}
      wide
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={saving}>
            Abbrechen
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {saving ? (
              <>
                <Spinner /> Speichern…
              </>
            ) : (
              'Schritt speichern'
            )}
          </button>
        </>
      }
    >
      {localError && <ErrorBox message={localError} onClose={() => setLocalError(null)} />}

      {supportsTarget && (
        <Field
          label="Zielelement"
          hint="Der Picker öffnet den Browser der Seite. Klicke dort direkt auf das Element, das dieser Schritt steuern soll."
        >
          {hasUsableTarget(target) ? (
            <>
              <div className="fe-target-ref">
                <div className="flex-between gap-8 wrap">
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      {target.label || target.textSnippet || 'Element ohne Beschriftung'}
                    </div>
                    <div className="faint mono mt-8">
                      {(target.tagName ?? 'element').toLowerCase()} · {target.strategies.length} Strategie
                      {target.strategies.length === 1 ? '' : 'n'}
                    </div>
                    {target.strategies[0] && (
                      <div className="faint mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {target.strategies[0].kind}: {target.strategies[0].value}
                      </div>
                    )}
                  </div>
                  <Badge color="blue">{target.strategies.length} Strategien</Badge>
                </div>
              </div>
              <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
                Element neu wählen (Picker)
              </button>
            </>
          ) : (
            <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
              Element wählen (Picker)
            </button>
          )}

          {pickerBusy && (
            <div className="fe-picker-hint">
              <Spinner />
              <span>Klicke im Browser auf das gewünschte Element (ESC = Abbrechen)</span>
            </div>
          )}
          {pickerMessage && !pickerBusy && <div className="fe-inline-note">{pickerMessage}</div>}
          {missingRequiredTarget && !pickerMessage && (
            <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
              Dieser Schritt benötigt ein Zielelement, bevor er gespeichert werden kann.
            </div>
          )}
        </Field>
      )}

      {draft.type === 'navigate' && (
        <Field label="URL">
          <input
            className="input mono"
            value={draft.url}
            onChange={(e) => patchDraft({ url: e.target.value })}
            placeholder="https://…"
          />
        </Field>
      )}

      {draft.type === 'click' && (
        <Field label="Klick-Verhalten">
          <CheckRow
            checked={draft.isSubmit ?? false}
            onChange={(checked) => patchDraft({ isSubmit: checked })}
            label="Das ist der finale Absenden-Button"
            hint="Wenn Auto-Submit deaktiviert ist, wartet der Flow an dieser Stelle auf deine manuelle Bestätigung."
          />
        </Field>
      )}

      {(draft.type === 'type' || draft.type === 'select' || draft.type === 'assertText') && (
        <Field
          label={draft.type === 'assertText' ? 'Erwarteter Text' : 'Wertquelle'}
          hint={draft.type === 'select' ? 'Der Wert wird zuerst als sichtbare Option und dann als technischer Wert versucht.' : undefined}
        >
          <ValueSourceEditor
            source={draft.source}
            onChange={(source) => patchDraft({ source })}
            allowPrompt={draft.type !== 'assertText'}
          />
        </Field>
      )}

      {draft.type === 'type' && (
        <CheckRow
          checked={draft.clearFirst ?? true}
          onChange={(checked) => patchDraft({ clearFirst: checked })}
          label="Vorhandenen Inhalt zuerst löschen"
          hint="Empfohlen bei Titel-, Beschreibungs- und Tag-Feldern."
        />
      )}

      {draft.type === 'press' && (
        <Field label="Taste" hint="Ohne Zielelement wird die Taste global auf der aktuellen Seite gedrückt.">
          <select className="select" value={draft.key} onChange={(e) => patchDraft({ key: e.target.value })}>
            {PRESS_KEYS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
            {!PRESS_KEYS.includes(draft.key) && <option value={draft.key}>{draft.key}</option>}
          </select>
        </Field>
      )}

      {draft.type === 'upload' && (
        <Field label="Dateiquelle">
          <FileSourceEditor source={draft.source} onChange={(source) => patchDraft({ source })} />
        </Field>
      )}

      {draft.type === 'check' && (
        <Field label="Zustand">
          <CheckRow
            checked={draft.checked}
            onChange={(checked) => patchDraft({ checked })}
            label="Checkbox aktivieren"
            hint="Ausgeschaltet bedeutet: Die Checkbox wird beim Lauf explizit deaktiviert."
          />
        </Field>
      )}

      {draft.type === 'wait' && (
        <Field label="Wartezeit in Millisekunden" hint="1000 ms = 1 Sekunde">
          <input
            className="input"
            type="number"
            min={0}
            step={100}
            value={draft.ms}
            onChange={(e) => patchDraft({ ms: Math.max(0, Number(e.target.value) || 0) })}
          />
        </Field>
      )}

      {draft.type === 'waitFor' && (
        <Field label="Zeitlimit in Millisekunden (optional)">
          <input
            className="input"
            type="number"
            min={0}
            step={500}
            value={draft.timeoutMs ?? ''}
            onChange={(e) =>
              patchDraft({ timeoutMs: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })
            }
            placeholder="Standard: doppeltes Schritt-Timeout"
          />
        </Field>
      )}

      {draft.type === 'expectNavigation' && (
        <Field label="Zeitlimit in Millisekunden (optional)">
          <input
            className="input"
            type="number"
            min={0}
            step={500}
            value={draft.timeoutMs ?? ''}
            onChange={(e) =>
              patchDraft({ timeoutMs: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })
            }
            placeholder="15000"
          />
        </Field>
      )}

      {(draft.type === 'captureUrl' || draft.type === 'extractText') && (
        <Field
          label="Ergebnis-Schlüssel"
          hint="Unter diesem Namen erscheint der Wert später im Ergebnis des Laufs."
        >
          <input
            className="input mono"
            value={draft.resultKey}
            onChange={(e) => patchDraft({ resultKey: e.target.value })}
            placeholder="resultUrl"
          />
        </Field>
      )}

      <hr className="divider" />

      <Field label="Notiz">
        <textarea
          className="textarea"
          value={draft.note ?? ''}
          onChange={(e) => patchDraft({ note: e.target.value })}
          placeholder="Optional: Was macht dieser Schritt? Worauf muss man achten?"
          style={{ minHeight: 64 }}
        />
      </Field>

      <CheckRow
        checked={draft.optional ?? false}
        onChange={(checked) => patchDraft({ optional: checked })}
        label="Bei Fehler überspringen"
        hint="Optionale Schritte brechen den Lauf nicht ab, wenn sie fehlschlagen."
      />
      <CheckRow
        checked={draft.disabled ?? false}
        onChange={(checked) => patchDraft({ disabled: checked })}
        label="Schritt deaktivieren"
        hint="Deaktivierte Schritte bleiben im Flow erhalten, werden aber beim Ausführen übersprungen."
      />
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Schrittliste
// ---------------------------------------------------------------------------

function StepList(props: {
  steps: Step[];
  busy: boolean;
  onEdit: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onToggleDisabled: (index: number) => void;
  onDelete: (index: number) => void;
  onAdd: () => void;
}) {
  if (props.steps.length === 0) {
    return (
      <EmptyState
        icon="↯"
        title="Noch keine Schritte"
        text="Zeichne den Ablauf einmal im Browser auf oder füge manuell den ersten Schritt hinzu."
        action={
          <button className="btn primary" onClick={props.onAdd}>
            + Schritt
          </button>
        }
      />
    );
  }

  return (
    <div className="step-list">
      {props.steps.map((step, index) => {
        const desc = describeStep(step);
        return (
          <div key={step.id} className={`step-item${step.disabled ? ' disabled' : ''}`}>
            <div className="step-num">{index + 1}</div>
            <div className={`step-type ${step.type.toLowerCase()}`}>{STEP_TYPE_LABELS[step.type]}</div>
            <div className="step-desc" title={`${desc}${step.note ? ` — ${step.note}` : ''}`}>
              {desc}
              {step.note && <span className="faint"> · {step.note}</span>}
            </div>
            <div className="fe-step-flags">
              {step.optional && <Badge color="amber">optional</Badge>}
              {step.type === 'click' && step.isSubmit && <Badge color="red">Absenden</Badge>}
              {step.disabled && <Badge>deaktiviert</Badge>}
            </div>
            <div className="step-actions">
              <button className="btn ghost small" onClick={() => props.onEdit(index)}>
                Bearbeiten
              </button>
              <button className="btn ghost small" onClick={() => props.onDuplicate(index)} disabled={props.busy}>
                Duplizieren
              </button>
              <button
                className="btn ghost small"
                onClick={() => props.onMove(index, -1)}
                disabled={props.busy || index === 0}
                title="Schritt nach oben verschieben"
                aria-label="Schritt nach oben verschieben"
              >
                ↑
              </button>
              <button
                className="btn ghost small"
                onClick={() => props.onMove(index, 1)}
                disabled={props.busy || index === props.steps.length - 1}
                title="Schritt nach unten verschieben"
                aria-label="Schritt nach unten verschieben"
              >
                ↓
              </button>
              <button className="btn ghost small" onClick={() => props.onToggleDisabled(index)} disabled={props.busy}>
                {step.disabled ? 'Aktivieren' : 'Deaktivieren'}
              </button>
              <button className="btn danger small" onClick={() => props.onDelete(index)} disabled={props.busy}>
                Löschen
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AddStepModal(props: { onClose: () => void; onSelect: (type: StepType) => void }) {
  return (
    <Modal title="Schritt hinzufügen" onClose={props.onClose} wide>
      <p className="muted mb-16">Wähle den Typ des neuen Schritts. Die Details kannst du direkt danach festlegen.</p>
      <div className="fe-step-type-grid">
        {STEP_TYPES.map((type) => (
          <button key={type} className="fe-step-type-choice" onClick={() => props.onSelect(type)}>
            <span className={`step-type ${type.toLowerCase()}`}>{STEP_TYPE_LABELS[type]}</span>
            <span className="fe-step-type-hint">{STEP_TYPE_HINTS[type]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------

function RecorderPanel(props: {
  recording: boolean;
  busy: boolean;
  events: RecorderEvent[];
  message: { kind: 'success' | 'warning' | 'info'; text: string } | null;
  onStart: () => void;
  onStop: () => void;
}) {
  return (
    <>
      <h3 className="section-title">Aufzeichnen</h3>
      <div className="card">
        <div className="flex-between gap-12 wrap">
          <div className="grow">
            <div className="card-title">Browser-Ablauf aufzeichnen</div>
            <div className="card-meta">
              Klicke den Upload-Prozess im Browser einmal komplett durch. Du kannst die Schritte danach hier
              bearbeiten und Datensatz-Felder zuweisen.
            </div>
          </div>
          {props.recording ? (
            <button className="btn danger" onClick={props.onStop} disabled={props.busy}>
              {props.busy ? <Spinner /> : null} Aufnahme stoppen
            </button>
          ) : (
            <button className="btn primary" onClick={props.onStart} disabled={props.busy}>
              {props.busy ? <Spinner /> : null} Aufzeichnen
            </button>
          )}
        </div>

        {props.recording && (
          <div className="fe-recording-banner mt-16">
            <span className="fe-rec-dot" />
            <div>
              <div style={{ color: 'var(--red)', fontWeight: 700 }}>
                Aufnahme läuft — führe den Ablauf im Browser aus
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                Jede erkannte Aktion erscheint unten live. Wenn du fertig bist, klicke auf „Aufnahme stoppen“.
              </div>
            </div>
          </div>
        )}

        {props.message && (
          <div className="mt-16">
            <Notice kind={props.message.kind}>{props.message.text}</Notice>
          </div>
        )}

        {(props.recording || props.events.length > 0) && (
          <div className="mt-16">
            <div className="flex-between mb-8">
              <div className="faint">
                {props.recording ? 'Live-Aufzeichnung' : 'Zuletzt aufgezeichnete Events'} · {props.events.length} Event
                {props.events.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="log-view">
              {props.events.length === 0 ? (
                <div className="log-line info">
                  <span className="msg">Noch keine Events – warte auf deine erste Aktion im Browser…</span>
                </div>
              ) : (
                props.events.map((ev, index) => (
                  <div className="log-line info" key={`${ev.at}-${index}`}>
                    <span className="time">{formatTime(ev.at)}</span>
                    <span className="fe-log-meta">{RECORDER_KIND_LABELS[ev.kind]}</span>
                    <span className="msg">{describeRecorderEvent(ev)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Testlauf
// ---------------------------------------------------------------------------

interface ActiveRunFilter {
  id?: string;
  datasetId: string;
  siteId: string;
  flowId: string;
  notBeforeMs: number;
}

function TestRunSection(props: {
  open: boolean;
  onToggle: () => void;
  datasets: Dataset[];
  siteId: string;
  flowId: string;
  flowAutoSubmit: boolean;
  flowSaving: boolean;
  onOpenDatasets: () => void;
}) {
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [autoSubmit, setAutoSubmit] = useState(props.flowAutoSubmit);
  const [run, setRun] = useState<PublishRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [aborting, setAborting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const runFilter = useRef<ActiveRunFilter | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      runFilter.current = null;
    };
  }, []);

  useEffect(() => {
    setAutoSubmit(props.flowAutoSubmit);
  }, [props.flowAutoSubmit, props.flowId]);

  useEffect(() => {
    if (props.datasets.length === 0) {
      setSelectedDatasetId('');
      return;
    }
    if (!props.datasets.some((d) => d.id === selectedDatasetId)) {
      setSelectedDatasetId(props.datasets[0].id);
    }
  }, [props.datasets, selectedDatasetId]);

  useEffect(() => {
    const off = window.multifile.onRunUpdate((incoming) => {
      const filter = runFilter.current;
      if (!filter) return;

      const matchesKnownId = !!filter.id && incoming.id === filter.id;
      const matchesCandidate =
        !filter.id &&
        incoming.datasetId === filter.datasetId &&
        incoming.siteId === filter.siteId &&
        incoming.flowId === filter.flowId &&
        Date.parse(incoming.startedAt) >= filter.notBeforeMs - 1000;

      if (!matchesKnownId && !matchesCandidate) return;
      if (!filter.id) filter.id = incoming.id;
      if (mounted.current) setRun(incoming);
    });
    return off;
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [run?.log.length]);

  const active = isActiveRun(run);

  const startRun = async () => {
    if (!selectedDatasetId || starting || active || props.flowSaving) return;

    runFilter.current = {
      datasetId: selectedDatasetId,
      siteId: props.siteId,
      flowId: props.flowId,
      notBeforeMs: Date.now(),
    };
    setRun(null);
    setRunError(null);
    setStarting(true);

    try {
      const result = await window.multifile.runFlow(selectedDatasetId, props.siteId, props.flowId, {
        autoSubmit,
        keepOpen: true,
      });
      if (runFilter.current) runFilter.current.id = result.id;
      if (mounted.current) setRun(result);
    } catch (err) {
      runFilter.current = null;
      if (mounted.current) setRunError(`Testlauf konnte nicht gestartet werden: ${errorText(err)}`);
    } finally {
      if (mounted.current) setStarting(false);
    }
  };

  const abort = async () => {
    if (!run || !isActiveRun(run)) return;
    setAborting(true);
    setRunError(null);
    try {
      await window.multifile.abortRun(run.id);
    } catch (err) {
      setRunError(`Abbrechen fehlgeschlagen: ${errorText(err)}`);
    } finally {
      setAborting(false);
    }
  };

  const status = run ? runStatusMeta(run.status) : starting ? { label: 'Startet', color: 'blue' as const } : null;
  const selectedDataset = props.datasets.find((d) => d.id === selectedDatasetId);

  return (
    <div className="card">
      <div className="card-header fe-test-header" onClick={props.onToggle}>
        <div>
          <div className="card-title">Testlauf</div>
          <div className="card-meta">Führe den gespeicherten Flow mit einem Datensatz probehalber aus.</div>
        </div>
        <div className="card-actions">
          {status && <Badge color={status.color}>{status.label}</Badge>}
          <button
            className="btn ghost small"
            onClick={(e) => {
              e.stopPropagation();
              props.onToggle();
            }}
          >
            {props.open ? 'Einklappen' : 'Ausklappen'}
          </button>
        </div>
      </div>

      {props.open && (
        <div className="mt-16">
          {props.datasets.length === 0 ? (
            <EmptyState
              icon="□"
              title="Keine Datensätze vorhanden"
              text="Für einen Testlauf brauchst du mindestens einen Datensatz mit Titel, Beschreibung und Dateien."
              action={
                <button className="btn primary" onClick={props.onOpenDatasets}>
                  Datensätze öffnen
                </button>
              }
            />
          ) : (
            <>
              <div className="form-row">
                <Field label="Datensatz">
                  <select
                    className="select"
                    value={selectedDatasetId}
                    onChange={(e) => setSelectedDatasetId(e.target.value)}
                    disabled={starting || active}
                  >
                    {props.datasets.map((dataset) => (
                      <option key={dataset.id} value={dataset.id}>
                        {dataset.title || 'Ohne Titel'} ({dataset.files.length} Datei{dataset.files.length === 1 ? '' : 'en'})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Auto-Submit für diesen Test">
                  <CheckRow
                    checked={autoSubmit}
                    onChange={setAutoSubmit}
                    label="Absenden-Klick automatisch ausführen"
                    hint="Wenn deaktiviert, wartet der Flow vor dem finalen Absenden auf deine Bestätigung."
                    disabled={starting || active}
                  />
                </Field>
              </div>

              {selectedDataset && (
                <div className="faint mb-8">
                  Gewählt: {selectedDataset.title || 'Ohne Titel'} · {selectedDataset.tags.length} Tag
                  {selectedDataset.tags.length === 1 ? '' : 's'} · {selectedDataset.files.length} Datei
                  {selectedDataset.files.length === 1 ? '' : 'en'}
                </div>
              )}

              <div className="flex gap-8 wrap mb-16">
                <button
                  className="btn primary"
                  onClick={() => void startRun()}
                  disabled={!selectedDatasetId || starting || active || props.flowSaving}
                  title={props.flowSaving ? 'Flow-Änderungen werden noch gespeichert' : undefined}
                >
                  {starting && !run ? (
                    <>
                      <Spinner /> Starte Testlauf…
                    </>
                  ) : active ? (
                    <>
                      <Spinner /> Testlauf läuft…
                    </>
                  ) : (
                    'Testlauf starten'
                  )}
                </button>
                {run && active && (
                  <button className="btn danger" onClick={() => void abort()} disabled={aborting}>
                    {aborting ? (
                      <>
                        <Spinner /> Breche ab…
                      </>
                    ) : (
                      'Testlauf abbrechen'
                    )}
                  </button>
                )}
              </div>

              {props.flowSaving && (
                <div className="faint mb-8">Flow-Änderungen werden noch gespeichert; der Testlauf ist gleich verfügbar.</div>
              )}

              {runError && <ErrorBox message={runError} onClose={() => setRunError(null)} />}

              {run?.errorMessage && <ErrorBox message={run.errorMessage} />}

              {run && (
                <>
                  <div className="flex gap-8 wrap mb-8">
                    <Badge color={status?.color}>{status?.label}</Badge>
                    <span className="faint">
                      Lauf {run.id.slice(0, 8)} · gestartet {new Date(run.startedAt).toLocaleString('de-DE')}
                    </span>
                  </div>
                  <div className="log-view" ref={logRef}>
                    {run.log.length === 0 ? (
                      <div className="log-line info">
                        <span className="msg">Noch keine Log-Einträge…</span>
                      </div>
                    ) : (
                      run.log.map((entry, index) => {
                        const stepLabel = entry.stepIndex >= 0 ? `Schritt ${entry.stepIndex + 1}` : 'Start';
                        return (
                          <div className={`log-line ${entry.status}`} key={`${entry.at}-${entry.stepId}-${index}`}>
                            <span className="time">{formatTime(entry.at)}</span>
                            <span className="fe-log-meta">{stepLabel}</span>
                            <span className="msg">
                              {entry.message ?? STEP_TYPE_LABELS[entry.stepType]}
                              {entry.durationMs !== undefined && <span className="faint"> · {entry.durationMs} ms</span>}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {Object.keys(run.captured).length > 0 && (
                    <div className="mt-8">
                      <div className="faint mb-8">Erkannte Ergebnisse</div>
                      {Object.entries(run.captured).map(([key, value]) => (
                        <div className="file-pill mb-8" key={key} style={{ marginRight: 6 }}>
                          <span className="kind">{key}</span>
                          <span className="mono">{value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hauptansicht
// ---------------------------------------------------------------------------

export function FlowEditor(props: ViewProps & { siteId: string; flowId: string }) {
  const { nav, siteId, flowId } = props;

  const [loading, setLoading] = useState(true);
  const [site, setSite] = useState<Site | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingFlow, setSavingFlow] = useState(false);

  const [settings, setSettings] = useState({ name: '', startUrl: '', autoSubmit: false });
  const [settingsSavedMessage, setSettingsSavedMessage] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [recordedEvents, setRecordedEvents] = useState<RecorderEvent[]>([]);
  const [recorderMessage, setRecorderMessage] = useState<{ kind: 'success' | 'warning' | 'info'; text: string } | null>(
    null,
  );

  const [addStepOpen, setAddStepOpen] = useState(false);
  const [editing, setEditing] = useState<{ step: Step; index: number | null } | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const [testOpen, setTestOpen] = useState(false);
  const testSectionRef = useRef<HTMLDivElement | null>(null);

  const flowRef = useRef<Flow | null>(null);
  const persistedFlowRef = useRef<Flow | null>(null);
  const flowRevisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recordingRef = useRef(false);

  useEffect(() => {
    flowRef.current = flow;
  }, [flow]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  // Site, Flow und Datensätze laden
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const [sites, datasetList] = await Promise.all([
          window.multifile.listSites(),
          window.multifile.listDatasets(),
        ]);
        if (cancelled) return;

        const foundSite = sites.find((s) => s.id === siteId) ?? null;
        const foundFlow = foundSite?.flows.find((f) => f.id === flowId) ?? null;
        setDatasets(datasetList);

        if (!foundSite) throw new Error('Die Seite zu diesem Flow wurde nicht gefunden.');
        if (!foundFlow) throw new Error('Der Flow wurde nicht gefunden. Möglicherweise wurde er gelöscht.');

        setSite(foundSite);
        setFlow(foundFlow);
        persistedFlowRef.current = foundFlow;
        setSettings({ name: foundFlow.name, startUrl: foundFlow.startUrl, autoSubmit: foundFlow.autoSubmit });
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [siteId, flowId]);

  // Live-Recorder-Events abonnieren. Wichtig: Cleanup beim Unmount.
  useEffect(() => {
    const off = window.multifile.onRecorderEvent((eventSiteId, ev) => {
      if (eventSiteId !== siteId || !recordingRef.current) return;
      setRecordedEvents((prev) => [...prev, ev]);
    });
    return off;
  }, [siteId]);

  const persistFlow = useCallback(
    async (nextFlow: Flow): Promise<boolean> => {
      const previous = flowRef.current;
      const payload: Flow = { ...nextFlow, updatedAt: new Date().toISOString() };
      const revision = ++flowRevisionRef.current;

      // Optimistisch anzeigen, damit schnelle Bedienung und Sortierung flüssig bleiben.
      flowRef.current = payload;
      setFlow(payload);
      setSavingFlow(true);
      setError(null);

      // Speicherungen streng in Reihenfolge der Nutzeraktionen ausführen. Das ist
      // wichtig, weil jeder saveFlow-Aufruf einen kompletten Flow-Snapshot ersetzt.
      const enqueueSave = () => window.multifile.saveFlow(siteId, payload);
      const savePromise = saveQueueRef.current.then(enqueueSave, enqueueSave);
      saveQueueRef.current = savePromise.then(
        () => undefined,
        () => undefined,
      );

      try {
        const updatedSite = await savePromise;
        const savedFlow = updatedSite.flows.find((f) => f.id === payload.id) ?? payload;
        persistedFlowRef.current = savedFlow;

        // Eine neuere optimistische Änderung darf durch die Antwort einer älteren
        // Speicherung nicht überschrieben werden.
        if (revision === flowRevisionRef.current) {
          setSite(updatedSite);
          flowRef.current = savedFlow;
          setFlow(savedFlow);
        }
        return true;
      } catch (err) {
        // Wenn bereits eine neuere Änderung existiert, enthält deren Snapshot diese
        // Änderung ebenfalls. Der nächste Speicherversuch kann sie daher noch
        // persistieren; ein Rollback würde sonst fälschlich auch die neuere Änderung entfernen.
        if (revision !== flowRevisionRef.current) return true;

        const rollback = persistedFlowRef.current ?? previous;
        if (rollback) {
          flowRef.current = rollback;
          setFlow(rollback);
        }
        setError(`Speichern fehlgeschlagen: ${errorText(err)}`);
        return false;
      } finally {
        if (revision === flowRevisionRef.current) setSavingFlow(false);
      }
    },
    [siteId],
  );

  const updateSteps = async (updater: (steps: Step[]) => Step[]): Promise<boolean> => {
    const current = flowRef.current;
    if (!current) return false;
    return persistFlow({ ...current, steps: updater(current.steps) });
  };

  const saveSettings = async () => {
    const current = flowRef.current;
    if (!current) return;
    if (!settings.name.trim()) {
      setError('Der Flow-Name darf nicht leer sein.');
      return;
    }
    const cleaned = {
      name: settings.name.trim(),
      startUrl: settings.startUrl.trim(),
      autoSubmit: settings.autoSubmit,
    };
    const ok = await persistFlow({
      ...current,
      ...cleaned,
    });
    if (ok) {
      // Wenn der Nutzer während des Speicherns bereits weitergetippt hat,
      // diese neueren Eingaben nicht wieder überschreiben.
      setSettings((current) =>
        current.name === settings.name && current.startUrl === settings.startUrl && current.autoSubmit === settings.autoSubmit
          ? cleaned
          : current,
      );
      setSettingsSavedMessage('Flow-Einstellungen gespeichert.');
      window.setTimeout(() => setSettingsSavedMessage(null), 2500);
    }
  };

  const startRecording = async () => {
    const current = flowRef.current;
    if (!current || recording || recordingBusy) return;

    setError(null);
    setRecorderMessage(null);
    setRecordedEvents([]);
    recordingRef.current = true;
    setRecording(true);
    setRecordingBusy(true);

    try {
      await window.multifile.startRecording(siteId, current.startUrl);
    } catch (err) {
      recordingRef.current = false;
      setRecording(false);
      setError(`Aufnahme konnte nicht gestartet werden: ${errorText(err)}`);
    } finally {
      setRecordingBusy(false);
    }
  };

  const stopRecording = async () => {
    if (!recording || recordingBusy) return;
    setRecordingBusy(true);
    setError(null);

    try {
      const returnedEvents = await window.multifile.stopRecording(siteId);
      recordingRef.current = false;
      setRecording(false);

      // Das Main-Backend liefert die bereits nachbearbeitete, maßgebliche
      // Event-Liste (z. B. ohne Doppelklick-Noise). Nur diese wird umgewandelt.
      const events = returnedEvents;
      setRecordedEvents(events);

      const newSteps = recorderEventsToSteps(events);
      if (newSteps.length === 0) {
        setRecorderMessage({
          kind: 'warning',
          text: 'Aufnahme beendet, aber es wurden keine verwertbaren Schritte erkannt. Events ohne eindeutiges Zielelement werden verworfen.',
        });
        return;
      }

      const current = flowRef.current;
      if (!current) return;
      const mergedSteps = current.steps.length === 0 ? newSteps : [...current.steps, ...newSteps];
      const ok = await persistFlow({ ...current, steps: mergedSteps });
      if (ok) {
        setRecorderMessage({
          kind: 'success',
          text: `Aufnahme beendet: ${newSteps.length} Schritt${newSteps.length === 1 ? '' : 'e'} ${
            current.steps.length === 0 ? 'übernommen' : 'angehängt'
          }. Weise nun bei Text- und Upload-Schritten die passenden Datensatz-Felder und Dateiquellen zu.`,
        });
      }
    } catch (err) {
      setError(`Aufnahme konnte nicht beendet werden: ${errorText(err)}`);
    } finally {
      setRecordingBusy(false);
    }
  };

  const openRecorder = recording ? stopRecording : startRecording;

  const openTestRun = () => {
    setTestOpen(true);
    window.setTimeout(() => {
      testSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const addStepOfType = (type: StepType) => {
    const current = flowRef.current;
    if (!current) return;
    setAddStepOpen(false);
    setEditing({ step: createDefaultStep(type, current.startUrl), index: null });
  };

  const saveEditedStep = async (updated: Step): Promise<boolean> => {
    if (!editing) return false;
    return updateSteps((steps) => {
      const next = [...steps];
      if (editing.index === null) {
        next.push(updated);
      } else {
        const originalIndex = next.findIndex((s) => s.id === editing.step.id);
        if (originalIndex >= 0) next[originalIndex] = updated;
        else next.push(updated);
      }
      return next;
    });
  };

  const duplicateStep = async (index: number) => {
    await updateSteps((steps) => {
      const original = steps[index];
      if (!original) return steps;
      const copy = cloneStep(original);
      copy.id = crypto.randomUUID();
      copy.note = copy.note ? `${copy.note} (Kopie)` : undefined;
      const next = [...steps];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const moveStep = async (index: number, delta: -1 | 1) => {
    await updateSteps((steps) => {
      const target = index + delta;
      if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) return steps;
      const next = [...steps];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const toggleDisabled = async (index: number) => {
    await updateSteps((steps) => {
      const step = steps[index];
      if (!step) return steps;
      const next = [...steps];
      next[index] = { ...step, disabled: !step.disabled } as Step;
      return next;
    });
  };

  const confirmDelete = async () => {
    if (deleteIndex === null) return;
    const ok = await updateSteps((steps) => steps.filter((_, index) => index !== deleteIndex));
    if (ok) setDeleteIndex(null);
  };

  const settingsDirty =
    !!flow &&
    (settings.name !== flow.name || settings.startUrl !== flow.startUrl || settings.autoSubmit !== flow.autoSubmit);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 40 }}>
        <Spinner /> <span className="muted">Flow wird geladen…</span>
      </div>
    );
  }

  if (!site || !flow) {
    return (
      <div>
        <button className="btn ghost" onClick={nav.goBack}>
          ← Zurück
        </button>
        <div className="mt-16">{error ? <ErrorBox message={error} /> : null}</div>
        <EmptyState
          icon="?"
          title="Flow nicht gefunden"
          text="Der angeforderte Flow oder die zugehörige Seite existiert nicht mehr."
          action={
            <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
              Zu den Seiten
            </button>
          }
        />
      </div>
    );
  }

  const deleteStep = deleteIndex !== null ? flow.steps[deleteIndex] : undefined;

  return (
    <div>
      <style>{FLOW_EDITOR_CSS}</style>

      <div className="page-header">
        <div className="flex gap-12" style={{ alignItems: 'flex-start' }}>
          <button className="btn ghost" onClick={nav.goBack}>
            ← Zurück
          </button>
          <div>
            <div className="page-title">{flow.name}</div>
            <div className="page-subtitle">
              {site.name} · {flow.steps.length} Schritt{flow.steps.length === 1 ? '' : 'e'}
              {savingFlow && <span> · wird gespeichert…</span>}
            </div>
          </div>
        </div>
        <div className="actions wrap">
          <button className={`btn ${recording ? 'danger' : 'primary'}`} onClick={() => void openRecorder()} disabled={recordingBusy}>
            {recordingBusy ? <Spinner /> : null}
            {recording ? 'Aufnahme stoppen' : 'Aufzeichnen'}
          </button>
          <button className="btn" onClick={() => setAddStepOpen(true)}>
            + Schritt
          </button>
          <button className="btn" onClick={openTestRun}>
            Testlauf
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header mb-8">
          <div>
            <div className="card-title">Flow-Einstellungen</div>
            <div className="card-meta">Grundeinstellungen für Aufnahme und Ausführung.</div>
          </div>
          <div className="card-actions">
            {settingsSavedMessage && <Badge color="green">gespeichert</Badge>}
            <button
              className="btn primary"
              onClick={() => void saveSettings()}
              disabled={!settingsDirty || savingFlow || !settings.name.trim()}
            >
              {savingFlow ? <Spinner /> : null} Speichern
            </button>
          </div>
        </div>
        <div className="grid-2">
          <Field label="Name">
            <input
              className="input"
              value={settings.name}
              onChange={(e) => {
                setSettings((prev) => ({ ...prev, name: e.target.value }));
                setSettingsSavedMessage(null);
              }}
              placeholder="z. B. Modell hochladen"
            />
          </Field>
          <Field label="Start-URL" hint="Diese Seite wird vor Aufnahme und Ausführung geöffnet.">
            <input
              className="input mono"
              value={settings.startUrl}
              onChange={(e) => {
                setSettings((prev) => ({ ...prev, startUrl: e.target.value }));
                setSettingsSavedMessage(null);
              }}
              placeholder="https://…"
            />
          </Field>
        </div>
        <CheckRow
          checked={settings.autoSubmit}
          onChange={(checked) => {
            setSettings((prev) => ({ ...prev, autoSubmit: checked }));
            setSettingsSavedMessage(null);
          }}
          label="Letzten Absenden-Klick automatisch ausführen"
          hint="Wenn deaktiviert, stoppt der Flow vor einem als Absenden markierten Klick und wartet auf deine Bestätigung."
        />
      </div>

      <RecorderPanel
        recording={recording}
        busy={recordingBusy}
        events={recordedEvents}
        message={recorderMessage}
        onStart={() => void startRecording()}
        onStop={() => void stopRecording()}
      />

      <div className="flex-between mt-24 mb-8 gap-12 wrap">
        <h3 className="section-title" style={{ margin: 0 }}>
          Schritte
        </h3>
        <button className="btn" onClick={() => setAddStepOpen(true)}>
          + Schritt
        </button>
      </div>

      <StepList
        steps={flow.steps}
        busy={savingFlow}
        onEdit={(index) => {
          const step = flow.steps[index];
          if (step) setEditing({ step: cloneStep(step), index });
        }}
        onDuplicate={(index) => void duplicateStep(index)}
        onMove={(index, delta) => void moveStep(index, delta)}
        onToggleDisabled={(index) => void toggleDisabled(index)}
        onDelete={setDeleteIndex}
        onAdd={() => setAddStepOpen(true)}
      />

      <div className="mt-24" ref={testSectionRef}>
        <TestRunSection
          open={testOpen}
          onToggle={() => setTestOpen((open) => !open)}
          datasets={datasets}
          siteId={siteId}
          flowId={flowId}
          flowAutoSubmit={flow.autoSubmit}
          flowSaving={savingFlow}
          onOpenDatasets={() => nav.go({ view: 'datasets' })}
        />
      </div>

      {addStepOpen && <AddStepModal onClose={() => setAddStepOpen(false)} onSelect={addStepOfType} />}

      {editing && (
        <StepEditModal
          step={editing.step}
          isNew={editing.index === null}
          siteId={siteId}
          startUrl={flow.startUrl}
          onClose={() => setEditing(null)}
          onSave={saveEditedStep}
        />
      )}

      {deleteStep && deleteIndex !== null && (
        <ConfirmDialog
          title="Schritt löschen"
          message={`Schritt ${deleteIndex + 1} „${describeStep(deleteStep)}“ wirklich löschen? Das kann nicht rückgängig gemacht werden.`}
          confirmLabel="Löschen"
          danger
          onCancel={() => setDeleteIndex(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
