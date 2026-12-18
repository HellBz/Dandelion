import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Dataset,
  DatasetFieldKey,
  DatasetFileKind,
  ElementRef,
  FileSource,
  Flow,
  PublishRun,
  RecorderEvent,
  RunStatus,
  Site,
  SiteLogin,
  Step,
  StepType,
  ValueSource,
} from '@shared/types';
import { staticT as t, staticTp, useI18n, currentLocale } from '../i18n';
import type { ViewProps } from '../nav';
import { Badge, BrowserVisibilitySelect, browserVisibilityToOverride, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner, type BrowserVisibility } from '../components';
import { describeStep, stepTypeHint, stepTypeLabel } from '../stepUtils';
import { stepUsesDataset } from '@shared/flowUtils';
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
  'apiRequest',
];

function stepTypeHintText(type: StepType): string {
  return stepTypeHint(type, t);
}

function datasetFieldLabel(key: string): string {
  return standardFieldLabelForEditor(key);
}

function standardFieldLabelForEditor(key: string): string {
  switch (key) {
    case 'title': return t('fields.standard.title');
    case 'description': return t('fields.standard.description');
    case 'shortDescription': return t('fields.standard.shortDescription');
    case 'tags': return t('fields.standard.tags');
    default: return key;
  }
}

const PRESS_KEYS = ['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'Space'];

function recorderKindLabel(kind: RecorderEvent['kind']): string {
  switch (kind) {
    case 'click': return t('stepTypes.click');
    case 'type': return t('stepTypes.type');
    case 'press': return t('stepTypes.press');
    case 'upload': return t('flowEditor.recorderKind.upload');
    case 'navigate': return t('stepTypes.navigate');
    case 'select': return t('flowEditor.recorderKind.select');
    case 'check': return t('stepTypes.check');
  }
}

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

const RECORDER_REVIEW_NOTE_PREFIX = 'ungesichtet';

const SUBMIT_BUTTON_TERMS = [
  'veröffentlichen',
  'publizieren',
  'submit',
  'hochladen',
  'upload',
  'posten',
  'create',
  'erstellen',
  'speichern',
  'fertig',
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
  box-shadow: 0 0 0 var(--red-pulse);
  animation: fe-rec-pulse 1.35s infinite;
  flex-shrink: 0;
}
@keyframes fe-rec-pulse {
  0% { box-shadow: 0 0 0 0 var(--red-pulse); }
  70% { box-shadow: 0 0 0 11px var(--red-pulse-clear); }
  100% { box-shadow: 0 0 0 0 var(--red-pulse-clear); }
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
  color: var(--accent-text);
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
.fe-radio-caption {
  padding: 8px 0 2px;
  color: var(--text-faint);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.fe-test-header { cursor: pointer; user-select: none; }
.fe-captured-value { overflow-wrap: anywhere; }
.step-item { flex-wrap: wrap; }
.step-desc { min-width: 160px; flex-basis: 240px; }
.step-actions { flex-wrap: wrap; justify-content: flex-end; flex-shrink: 1; margin-left: auto; }
.fe-step-selection-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-raised);
  margin-bottom: 8px;
}
.fe-select-all {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-dim);
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}
.fe-select-all:hover { color: var(--text); }
.fe-select-all input, .fe-step-checkbox {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--accent);
  flex-shrink: 0;
  cursor: pointer;
}
.fe-select-all input:disabled, .fe-step-checkbox:disabled { cursor: not-allowed; }
.fe-step-selection-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-left: auto;
}
.fe-step-selection-count {
  color: var(--accent-text);
  font-weight: 700;
  font-size: 12px;
  margin-right: 4px;
  white-space: nowrap;
}
.step-item.fe-step-selected {
  border-color: var(--accent);
  background: var(--bg-overlay);
}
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
  // Nicht über `in` prüfen: Bei `press` ist target optional und fehlt dann oft
  // komplett als Objekt-Eigenschaft, darf aber natürlich trotzdem ergänzt werden.
  if (!TARGET_EDITOR_TYPES.includes(step.type)) return step;
  return { ...step, target } as Step;
}

function hasUsableTarget(target: ElementRef | undefined): target is ElementRef {
  return !!target && target.strategies.length > 0;
}

function stepTypeClass(type: StepType): string {
  // `select` kollidiert mit der globalen Formularklasse `.select` (width: 100%).
  // Die Farbvarianten wie `.step-type.upload` und `.step-type.waitfor` bleiben erhalten.
  const variant = type === 'select' ? 'type-select' : type.toLowerCase();
  return `step-type ${variant}`;
}

function splitRecorderReviewNote(note: string | undefined): { needsReview: boolean; visibleNote?: string } {
  if (!note) return { needsReview: false };
  if (note === RECORDER_REVIEW_NOTE_PREFIX) return { needsReview: true };
  if (!note.startsWith(`${RECORDER_REVIEW_NOTE_PREFIX}:`)) {
    return { needsReview: false, visibleNote: note };
  }
  const visibleNote = note.slice(RECORDER_REVIEW_NOTE_PREFIX.length + 1).trim();
  return { needsReview: true, visibleNote: visibleNote || undefined };
}

function withRecorderReviewMarker(step: Step): Step {
  if (step.type !== 'type' && step.type !== 'upload') return step;
  const parsed = splitRecorderReviewNote(step.note);
  const existingNote = (parsed.needsReview ? parsed.visibleNote : step.note)?.trim();
  return {
    ...step,
    note: existingNote ? `${RECORDER_REVIEW_NOTE_PREFIX}: ${existingNote}` : RECORDER_REVIEW_NOTE_PREFIX,
  } as Step;
}

function withoutRecorderReviewMarker(step: Step): Step {
  const parsed = splitRecorderReviewNote(step.note);
  if (!parsed.needsReview) return step;
  const next = { ...step } as Step;
  if (parsed.visibleNote) next.note = parsed.visibleNote;
  else delete next.note;
  return next;
}

function looksLikeSubmitClick(step: Extract<Step, { type: 'click' }>): boolean {
  const strategyText = step.target.strategies
    .filter((strategy) => strategy.kind === 'text' || strategy.kind === 'label' || strategy.kind === 'role')
    .map((strategy) => strategy.value);
  const haystack = [step.target.label, step.target.textSnippet, ...strategyText]
    .filter((part): part is string => !!part)
    .join(' ')
    .toLowerCase();
  return SUBMIT_BUTTON_TERMS.some((term) => haystack.includes(term));
}

function prepareRecordedSteps(recordedSteps: Step[]): { steps: Step[]; submitMarked: boolean } {
  const steps = [...recordedSteps];
  let submitMarked = false;

  // Nur der letzte Klick ist als Absenden-Kandidat relevant; bei einem Nicht-Treffer
  // wird nicht weiter rückwärts gesucht.
  for (let index = steps.length - 1; index >= 0; index--) {
    const candidate = steps[index];
    if (candidate.type !== 'click') continue;
    if (looksLikeSubmitClick(candidate)) {
      steps[index] = { ...candidate, isSubmit: true };
      submitMarked = true;
    }
    break;
  }

  return { steps: steps.map(withRecorderReviewMarker), submitMarked };
}

function formatSecondsInput(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '';
  return (ms / 1000).toLocaleString(currentLocale(), { maximumFractionDigits: 3 });
}

function parseSecondsInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return Number.NaN;
  return Math.max(0, Math.round(Number(normalized) * 1000));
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
      return { id, type, target: emptyElementRef(), source: { kind: 'datasetKind', fileKind: 'model' } };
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
    case 'apiRequest':
      return {
        id,
        type,
        method: 'POST',
        url: 'https://',
        headers: {},
        bodyTemplate: '',
        extract: [],
      };
  }
}

function validateStep(step: Step): string | null {
  if (REQUIRED_TARGET_TYPES.includes(step.type) && !hasUsableTarget(targetOf(step))) {
    return t('validation.targetRequired');
  }
  if (step.type === 'navigate' && !step.url.trim()) return t('validation.navigationUrlRequired');
  if (step.type === 'apiRequest') {
    if (!step.url.trim() || step.url.trim() === 'https://') return t('validation.apiUrlRequired');
    if (!/^https?:\/\//i.test(step.url.trim()) && !step.url.includes('{{')) return t('validation.apiUrlInvalid');
    for (const rule of step.extract ?? []) {
      if (!rule.key.trim() || !rule.jsonPath.trim()) return t('validation.apiExtractIncomplete');
    }
    if (step.expect && !step.expect.jsonPath.trim()) return t('validation.apiExpectIncomplete');
  }
  if (step.type === 'wait' && (!Number.isFinite(step.ms) || step.ms < 0)) {
    return t('validation.waitPositive');
  }
  if (
    (step.type === 'waitFor' || step.type === 'expectNavigation') &&
    step.timeoutMs !== undefined &&
    (!Number.isFinite(step.timeoutMs) || step.timeoutMs < 0)
  ) {
    return t('validation.timeoutPositive');
  }
  if ((step.type === 'captureUrl' || step.type === 'extractText') && !step.resultKey.trim()) {
    return t('validation.resultKeyRequired');
  }
  if (step.type === 'press' && !step.key.trim()) return t('validation.keyRequired');
  if (step.type === 'assertText' && step.source.kind === 'prompt') {
    return t('validation.promptUnsupportedAssert');
  }
  if ((step.type === 'type' || step.type === 'select') && step.source.kind === 'prompt' && !step.source.promptLabel.trim()) {
    return t('validation.promptLabelRequired');
  }
  return null;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(currentLocale(), { hour12: false });
}

function targetName(target: ElementRef | undefined): string {
  if (!target) return '';
  return target.label || target.textSnippet || target.strategies[0]?.value || target.tagName || '';
}

function describeRecorderEvent(ev: RecorderEvent): string {
  const target = targetName(ev.target);
  switch (ev.kind) {
    case 'navigate':
      return t('flowEditor.recorder.navigate', { url: ev.url ?? t('flowEditor.recorder.unknownUrl') });
    case 'click':
      return t('stepDesc.click', { target: target || t('stepDesc.element') });
    case 'type':
      return t('flowEditor.recorder.type', { target: target || t('stepDesc.field'), value: ev.value ?? '' });
    case 'press':
      return target ? t('flowEditor.recorder.pressIn', { key: ev.key ?? '?', target }) : t('flowEditor.recorder.press', { key: ev.key ?? '?' });
    case 'upload':
      return t('flowEditor.recorder.upload', { target: target || t('flowEditor.recorder.fileField') });
    case 'select':
      return t('flowEditor.recorder.select', { value: ev.value ?? '', target: target || t('stepTypes.select') });
    case 'check':
      return t(ev.value === 'true' ? 'flowEditor.recorder.check.activate' : 'flowEditor.recorder.check.deactivate', { target: target || t('stepTypes.check') });
  }
}

function runStatusMeta(status: RunStatus): { label: string; color?: 'green' | 'red' | 'amber' | 'blue' } {
  switch (status) {
    case 'pending':
      return { label: t('status.pending'), color: 'blue' };
    case 'running':
      return { label: t('status.running'), color: 'amber' };
    case 'waiting_user':
      return { label: t('status.waitingInput'), color: 'amber' };
    case 'success':
      return { label: t('status.success'), color: 'green' };
    case 'error':
      return { label: t('status.error'), color: 'red' };
    case 'aborted':
      return { label: t('status.aborted') };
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
  const { t, tp, locale } = useI18n();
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
  const { t, tp, locale } = useI18n();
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

function SecondsInput(props: {
  valueMs: number | undefined;
  allowEmpty?: boolean;
  placeholder?: string;
  onChange: (ms: number | undefined) => void;
}) {
  const { t, tp, locale } = useI18n();
  const allowEmpty = props.allowEmpty ?? false;
  const [text, setText] = useState(() => formatSecondsInput(props.valueMs));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (focused) return;
    // Bei einer ungültigen Eingabe steht intern NaN. Den gerade eingegebenen
    // Text dann nicht wegformatieren, damit der Nutzer ihn korrigieren kann.
    if (props.valueMs !== undefined && Number.isNaN(props.valueMs)) return;
    setText(formatSecondsInput(props.valueMs));
    setInvalid(false);
  }, [props.valueMs, focused]);

  return (
    <>
      <input
        className="input"
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={props.placeholder}
        style={invalid ? { borderColor: 'var(--red)' } : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const nextText = e.target.value;
          setText(nextText);
          const parsed = parseSecondsInput(nextText);

          if (parsed === undefined) {
            setInvalid(!allowEmpty);
            props.onChange(allowEmpty ? undefined : Number.NaN);
            return;
          }
          if (Number.isNaN(parsed)) {
            setInvalid(true);
            props.onChange(Number.NaN);
            return;
          }
          setInvalid(false);
          props.onChange(parsed);
        }}
      />
      {invalid && (
        <div className="fe-inline-note" style={{ color: 'var(--red)' }}>
          {t('validation.invalidSeconds')}</div>
      )}
    </>
  );
}

function Notice(props: { kind: 'success' | 'warning' | 'info'; children: React.ReactNode }) {
  const { t, tp, locale } = useI18n();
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
  const { t, tp, locale } = useI18n();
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
      <Field label={t('flowEditor.formField')}>
        <select
          className="select"
          value={source.field}
          onChange={(e) => props.onChange({ ...source, field: e.target.value as DatasetFieldKey })}
        >
          <option value="title">{datasetFieldLabel('title')}</option>
          <option value="description">{datasetFieldLabel('description')}</option>
          <option value="shortDescription">{datasetFieldLabel('shortDescription')}</option>
          <option value="tags">{datasetFieldLabel('tags')}</option>
          {extraField && <option value={extraField}>{t('flowEditor.customFieldPrefix', { name: extraField.replace(/^custom:/, '') })}</option>}
        </select>
        {extraField && extraField.startsWith('custom:') && (
          <div className="fe-inline-note">
            {t('flowEditor.customFieldHint')}</div>
        )}
      </Field>

      {source.field === 'tags' && (
        <>
          <CheckRow
            checked={transform.hashtagPrefix ?? false}
            onChange={(checked) => updateTransform({ hashtagPrefix: checked })}
            label={t('flowEditor.hashtagPrefix')}
            hint={t('flowEditor.hashtagPrefix.hint')}
          />
          <Field label={t('flowEditor.tagMode')}>
            <select
              className="select"
              value={transform.tagMode ?? 'comma'}
              onChange={(e) => updateTransform({ tagMode: e.target.value as 'comma' | 'enter' | 'space' })}
            >
              <option value="comma">{t('flowEditor.tagMode.comma')}</option>
              <option value="enter">{t('flowEditor.tagMode.enter')}</option>
              <option value="space">{t('flowEditor.tagMode.space')}</option>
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
  multilineFixed?: boolean;
}) {
  const { t, tp, locale } = useI18n();
  const { source } = props;
  const allowPrompt = props.allowPrompt ?? true;
  const multilineFixed = props.multilineFixed ?? true;

  const switchKind = (kind: ValueSource['kind']) => {
    if (kind === source.kind) return;
    if (kind === 'datasetField') {
      props.onChange({ kind: 'datasetField', field: 'title', transform: { tagMode: 'comma' } });
    } else if (kind === 'fixed') {
      props.onChange({ kind: 'fixed', value: '' });
    } else {
      props.onChange({ kind: 'prompt', promptLabel: t('flowEditor.value.prompt.default') });
    }
  };

  return (
    <div>
      <div className="fe-radio-group">
        <RadioRow
          name="value-source"
          checked={source.kind === 'datasetField'}
          onChange={() => switchKind('datasetField')}
          label={t('flowEditor.formField')}
          hint={t('flowEditor.value.datasetField.hint')}
        />
        <RadioRow
          name="value-source"
          checked={source.kind === 'fixed'}
          onChange={() => switchKind('fixed')}
          label={t('flowEditor.value.fixed')}
          hint={t('flowEditor.value.fixed.hint')}
        />
        {allowPrompt && (
          <RadioRow
            name="value-source"
            checked={source.kind === 'prompt'}
            onChange={() => switchKind('prompt')}
            label={t('flowEditor.value.prompt')}
            hint={t('flowEditor.value.prompt.hint')}
          />
        )}
      </div>

      {source.kind === 'datasetField' && <DatasetFieldSourceEditor source={source} onChange={props.onChange} />}

      {source.kind === 'fixed' && (
        <div className="mt-8">
          <Field label={t('flowEditor.value.fixed')}>
            {multilineFixed ? (
              <textarea
                className="textarea"
                value={source.value}
                onChange={(e) => props.onChange({ ...source, value: e.target.value })}
                placeholder={t('flowEditor.value.fixed.placeholder')}
              />
            ) : (
              <input
                className="input"
                value={source.value}
                onChange={(e) => props.onChange({ ...source, value: e.target.value })}
                placeholder={t('flowEditor.value.fixed.placeholder')}
              />
            )}
          </Field>
        </div>
      )}

      {source.kind === 'prompt' && allowPrompt && (
        <div className="mt-8">
          <Field label={t('flowEditor.value.prompt.label')}>
            <input
              className="input"
              value={source.promptLabel}
              onChange={(e) => props.onChange({ ...source, promptLabel: e.target.value })}
              placeholder={t('flowEditor.value.prompt.placeholder')}
            />
          </Field>
        </div>
      )}

      {source.kind === 'prompt' && !allowPrompt && (
        <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
          {t('flowEditor.value.prompt.unsupported')}</div>
      )}
    </div>
  );
}

/** Gezielte Dateiquellen nach Dateiart des Eintrags */
const DATASET_KIND_OPTIONS: { fileKind: DatasetFileKind; label: string; hint: string }[] = [
  {
    fileKind: 'model',
    label: t('flowEditor.fileKind.model'),
    hint: t('flowEditor.fileKind.model.hint'),
  },
  {
    fileKind: 'gcode',
    label: t('flowEditor.fileKind.gcode'),
    hint: t('flowEditor.fileKind.gcode.hint'),
  },
  {
    fileKind: 'image',
    label: t('flowEditor.fileKind.image'),
    hint: t('flowEditor.fileKind.image.hint'),
  },
  {
    fileKind: 'other',
    label: t('flowEditor.fileKind.other'),
    hint: t('flowEditor.fileKind.other.hint'),
  },
];

function FileSourceEditor(props: {
  source: FileSource;
  onChange: (source: FileSource) => void;
}) {
  const { t, tp, locale } = useI18n();
  const { source } = props;
  return (
    <div className="fe-radio-group">
      <div className="fe-radio-caption">{t('flowEditor.fileSource.byKind')}</div>
      {DATASET_KIND_OPTIONS.map((option) => (
        <RadioRow
          key={option.fileKind}
          name="file-source"
          checked={source.kind === 'datasetKind' && source.fileKind === option.fileKind}
          onChange={() => props.onChange({ kind: 'datasetKind', fileKind: option.fileKind })}
          label={option.label}
          hint={option.hint}
        />
      ))}

      <div className="fe-radio-caption">{t('flowEditor.fileSource.byRole')}</div>
      {([
        { role: 'coverWide', label: t('imageRole.coverWide'), hint: t('flowEditor.fileSource.coverWide.hint') },
        { role: 'coverTall', label: t('imageRole.coverTall'), hint: t('flowEditor.fileSource.coverTall.hint') },
        { role: 'gallery', label: t('flowEditor.fileSource.gallery'), hint: t('flowEditor.fileSource.gallery.hint') },
        { role: 'print', label: t('flowEditor.fileSource.print'), hint: t('flowEditor.fileSource.print.hint') },
      ] as const).map((option) => (
        <RadioRow
          key={option.role}
          name="file-source"
          checked={source.kind === 'datasetImageRole' && source.role === option.role}
          onChange={() => props.onChange({ kind: 'datasetImageRole', role: option.role })}
          label={option.label}
          hint={option.hint}
        />
      ))}

      <div className="fe-radio-caption">{t('flowEditor.fileSource.legacy')}</div>
      <RadioRow
        name="file-source"
        checked={source.kind === 'datasetImages'}
        onChange={() => props.onChange({ kind: 'datasetImages' })}
        label={t('flowEditor.fileSource.allImages')}
        hint={t('flowEditor.fileSource.allImages.hint')}
      />
      <RadioRow
        name="file-source"
        checked={source.kind === 'datasetFiles'}
        onChange={() => props.onChange({ kind: 'datasetFiles' })}
        label={t('flowEditor.fileSource.allNonImages')}
        hint={t('flowEditor.fileSource.allNonImages.hint')}
      />

      {source.kind === 'fixedFiles' && (
        <div className="fe-inline-note" style={{ color: 'var(--amber)', padding: '0 0 6px' }}>
          {t('flowEditor.fileSource.fixedCurrent', { files: staticTp('count.fixedFile', source.paths.length) })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// apiRequest-Schritt-Editor
// ---------------------------------------------------------------------------

type ApiRequestStepType = Extract<Step, { type: 'apiRequest' }>;

function headersToLines(headers: Record<string, string> | undefined): string {
  return Object.entries(headers ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/** key=value-Zeilen in ein Header-Objekt überführen; Zeilen ohne = werden ignoriert */
function linesToHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key) headers[key] = value;
  }
  return headers;
}

function ApiRequestStepEditor(props: {
  step: ApiRequestStepType;
  onChange: (step: ApiRequestStepType) => void;
}) {
  const { t, tp, locale } = useI18n();
  const { step } = props;
  // Die Header werden als Rohtext geführt, damit halb fertige Zeilen beim
  // Tippen nicht verloren gehen; ins Schritt-Objekt wandern nur gültige Zeilen.
  const [headersText, setHeadersText] = useState(() => headersToLines(step.headers));

  const patch = (partial: Partial<ApiRequestStepType>) => {
    props.onChange({ ...step, ...partial });
  };

  const patchExtract = (index: number, partial: Partial<{ key: string; jsonPath: string }>) => {
    const next = (step.extract ?? []).map((rule, i) => (i === index ? { ...rule, ...partial } : rule));
    patch({ extract: next });
  };

  const removeExtract = (index: number) => {
    patch({ extract: (step.extract ?? []).filter((_, i) => i !== index) });
  };

  const addExtract = () => {
    patch({ extract: [...(step.extract ?? []), { key: '', jsonPath: '' }] });
  };

  return (
    <>
      <div className="notice-box info mb-8" role="note">
        <div>{t('flowEditor.api.placeholderHint')}</div>
        <div className="mono mt-8" style={{ fontSize: 12 }}>
          {'{{cookie.NAME}} · {{localStorage.KEY}} · {{field.title}} · {{var.key}} · {{uuid}} · {{unixtime}}'}
        </div>
      </div>

      <div className="form-row">
        <Field label={t('flowEditor.api.method')}>
          <select
            className="select"
            value={step.method}
            onChange={(e) => patch({ method: e.target.value as 'GET' | 'POST' })}
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
        </Field>
        <Field label={t('flowEditor.api.url')}>
          <input
            className="input mono"
            value={step.url}
            onChange={(e) => patch({ url: e.target.value })}
            placeholder="https://example.com/api/endpoint"
          />
        </Field>
      </div>

      <Field label={t('flowEditor.api.headers')} hint={t('flowEditor.api.headersHint')}>
        <textarea
          className="textarea mono"
          style={{ minHeight: 72, fontSize: 12 }}
          value={headersText}
          onChange={(e) => {
            setHeadersText(e.target.value);
            patch({ headers: linesToHeaders(e.target.value) });
          }}
          placeholder={'__cxy_token_={{cookie.model_token}}\ncontent-type=application/json'}
        />
      </Field>

      {step.method === 'POST' && (
        <Field label={t('flowEditor.api.body')} hint={t('flowEditor.api.bodyHint')}>
          <textarea
            className="textarea mono"
            style={{ minHeight: 72, fontSize: 12 }}
            value={step.bodyTemplate ?? ''}
            onChange={(e) => patch({ bodyTemplate: e.target.value })}
            placeholder={'{"begin": {{unixtimeMinus90d}}, "end": {{unixtime}}}'}
          />
        </Field>
      )}

      <Field label={t('flowEditor.api.expect')} hint={t('flowEditor.api.expectHint')}>
        <div className="form-row">
          <input
            className="input mono"
            value={step.expect?.jsonPath ?? ''}
            onChange={(e) => {
              const jsonPath = e.target.value;
              if (!jsonPath.trim() && !step.expect?.equals) {
                patch({ expect: undefined });
              } else {
                patch({ expect: { jsonPath, equals: step.expect?.equals } });
              }
            }}
            placeholder="msg"
          />
          <input
            className="input mono"
            value={step.expect?.equals ?? ''}
            onChange={(e) => {
              const equals = e.target.value;
              const jsonPath = step.expect?.jsonPath ?? '';
              patch({ expect: { jsonPath, equals: equals || undefined } });
            }}
            placeholder={t('flowEditor.api.expectEqualsPlaceholder')}
          />
        </div>
      </Field>

      <Field label={t('flowEditor.api.extract')} hint={t('flowEditor.api.extractHint')}>
        {(step.extract ?? []).map((rule, index) => (
          <div className="flex gap-8 mb-8" key={index}>
            <input
              className="input mono"
              style={{ flex: 1 }}
              value={rule.key}
              onChange={(e) => patchExtract(index, { key: e.target.value })}
              placeholder={t('flowEditor.api.extractKeyPlaceholder')}
            />
            <input
              className="input mono"
              style={{ flex: 2 }}
              value={rule.jsonPath}
              onChange={(e) => patchExtract(index, { jsonPath: e.target.value })}
              placeholder="result.continueDays"
            />
            <button type="button" className="btn ghost small" onClick={() => removeExtract(index)}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn small" onClick={addExtract}>
          {t('flowEditor.api.addExtract')}</button>
      </Field>
    </>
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
  loginId?: string;
  onClose: () => void;
  onSave: (step: Step) => Promise<boolean>;
}) {
  const { t, tp, locale } = useI18n();
  const [draft, setDraft] = useState<Step>(() => cloneStep(props.step));
  const [pickerBusy, setPickerBusy] = useState(false);
  const pickerBusyRef = useRef(false);
  const [pickerMessage, setPickerMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const patchDraft = (patch: Record<string, unknown>) => {
    setDraft((prev) => ({ ...prev, ...patch }) as Step);
  };

  const supportsTarget = TARGET_EDITOR_TYPES.includes(draft.type);
  const target = targetOf(draft);
  const missingRequiredTarget =
    REQUIRED_TARGET_TYPES.includes(draft.type) && !hasUsableTarget(target);

  const pickTarget = async () => {
    if (pickerBusyRef.current) return;
    pickerBusyRef.current = true;
    setPickerBusy(true);
    setPickerMessage(null);
    setLocalError(null);
    try {
      const ref = await window.multifile.pickElement(props.siteId, props.startUrl, props.loginId);
      if (ref && ref.strategies.length > 0) {
        setDraft((prev) => withTarget(prev, ref));
        setPickerMessage(t('flowEditor.target.picked'));
      } else if (ref) {
        setPickerMessage(t('flowEditor.target.noStrategies'));
      } else {
        setPickerMessage(t('flowEditor.target.cancelled'));
      }
    } catch (err) {
      setPickerMessage(t('errors.picker', { error: errorText(err) }));
    } finally {
      pickerBusyRef.current = false;
      setPickerBusy(false);
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    const validation = validateStep(draft);
    if (validation) {
      setLocalError(validation);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setLocalError(null);
    try {
      const ok = await props.onSave(draft);
      if (ok) {
        props.onClose();
      } else {
        setLocalError(t('errors.stepSave'));
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('flowEditor.stepModal.title', { mode: props.isNew ? t('flowEditor.stepModal.new') : t('flowEditor.stepModal.edit'), type: stepTypeLabel(draft.type, t) })}
      onClose={props.onClose}
      wide
      closable={!saving}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={saving}>
            {t('common.cancel')}</button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {saving ? (
              <>
                <Spinner /> {t('common.saving')}</>
            ) : (
              t('flowEditor.stepModal.save')
            )}
          </button>
        </>
      }
    >
      {localError && <ErrorBox message={localError} onClose={() => setLocalError(null)} />}

      {supportsTarget && (
        <Field
          label={t('flowEditor.target')}
          hint={t('flowEditor.target.hint')}
        >
          {hasUsableTarget(target) ? (
            <>
              <div className="fe-target-ref">
                <div className="flex-between gap-8 wrap">
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      {target.label || target.textSnippet || t('flowEditor.target.unlabeled')}
                    </div>
                    <div className="faint mono mt-8">
                      {(target.tagName ?? 'element').toLowerCase()}
                      {target.frameChain && target.frameChain.length > 0 ? t('flowEditor.target.inFrame') : ''}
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
              <div className="flex gap-8 wrap">
                <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
                  {t('flowEditor.target.repick')}</button>
                {draft.type === 'press' && (
                  <button className="btn ghost" onClick={() => patchDraft({ target: undefined })} disabled={pickerBusy}>
                    {t('flowEditor.target.remove')}</button>
                )}
              </div>
            </>
          ) : (
            <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
              {t('flowEditor.target.pick')}</button>
          )}

          {pickerBusy && (
            <div className="fe-picker-hint">
              <Spinner />
              <span>{t('flowEditor.target.pickActive')}</span>
            </div>
          )}
          {pickerMessage && !pickerBusy && <div className="fe-inline-note">{pickerMessage}</div>}
          {missingRequiredTarget && !pickerMessage && (
            <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
              {t('flowEditor.target.required')}</div>
          )}
        </Field>
      )}

      {draft.type === 'navigate' && (
        <Field label={t('flowEditor.url')}>
          <input
            className="input mono"
            value={draft.url}
            onChange={(e) => patchDraft({ url: e.target.value })}
            placeholder="https://…"
          />
        </Field>
      )}

      {draft.type === 'click' && (
        <Field label={t('flowEditor.clickBehavior')}>
          <CheckRow
            checked={draft.isSubmit ?? false}
            onChange={(checked) => patchDraft({ isSubmit: checked })}
            label={t('flowEditor.finalSubmit')}
            hint={t('flowEditor.finalSubmit.hint')}
          />
        </Field>
      )}

      {(draft.type === 'type' || draft.type === 'select' || draft.type === 'assertText') && (
        <Field
          label={draft.type === 'assertText' ? t('flowEditor.expectedText') : t('flowEditor.valueSource')}
          hint={draft.type === 'select' ? t('flowEditor.selectHint') : undefined}
        >
          <ValueSourceEditor
            source={draft.source}
            onChange={(source) => patchDraft({ source })}
            allowPrompt={draft.type !== 'assertText'}
            multilineFixed={draft.type === 'type'}
          />
        </Field>
      )}

      {draft.type === 'type' && (
        <CheckRow
          checked={draft.clearFirst ?? true}
          onChange={(checked) => patchDraft({ clearFirst: checked })}
          label={t('flowEditor.clearFirst')}
          hint={t('flowEditor.clearFirst.hint')}
        />
      )}

      {draft.type === 'press' && (
        <Field label={t('flowEditor.key')} hint={t('flowEditor.key.hint')}>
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
        <>
          <Field label={t('flowEditor.fileSource')}>
            <FileSourceEditor source={draft.source} onChange={(source) => patchDraft({ source })} />
          </Field>
          <Field
            label={t('flowEditor.slotName')}
            hint={t('flowEditor.slotName.hint')}
          >
            <input
              className="input"
              value={draft.slotName ?? ''}
              onChange={(e) => {
                const value = e.target.value;
                patchDraft({ slotName: value.trim() ? value : undefined });
              }}
              placeholder={t('flowEditor.slotName.placeholder')}
            />
          </Field>
        </>
      )}

      {draft.type === 'check' && (
        <Field label={t('flowEditor.state')}>
          <CheckRow
            checked={draft.checked}
            onChange={(checked) => patchDraft({ checked })}
            label={t('flowEditor.checkboxEnable')}
            hint={t('flowEditor.checkboxEnable.hint')}
          />
        </Field>
      )}

      {draft.type === 'wait' && (
        <Field label={t('flowEditor.waitSeconds')} hint={t('flowEditor.decimalHint')}>
          <SecondsInput valueMs={draft.ms} onChange={(ms) => patchDraft({ ms: ms ?? Number.NaN })} />
        </Field>
      )}

      {draft.type === 'waitFor' && (
        <Field label={t('flowEditor.timeoutSeconds')} hint={t('flowEditor.timeoutHint')}>
          <SecondsInput
            valueMs={draft.timeoutMs}
            allowEmpty
            onChange={(ms) => patchDraft({ timeoutMs: ms })}
            placeholder={t('flowEditor.defaultTimeout')}
          />
        </Field>
      )}

      {draft.type === 'expectNavigation' && (
        <Field label={t('flowEditor.timeoutSeconds')} hint={t('flowEditor.timeoutHint')}>
          <SecondsInput
            valueMs={draft.timeoutMs}
            allowEmpty
            onChange={(ms) => patchDraft({ timeoutMs: ms })}
            placeholder="15"
          />
        </Field>
      )}

      {draft.type === 'apiRequest' && (
        <ApiRequestStepEditor step={draft} onChange={(next) => setDraft(next as Step)} />
      )}

      {(draft.type === 'captureUrl' || draft.type === 'extractText') && (
        <Field
          label={t('flowEditor.resultKey')}
          hint={t('flowEditor.resultKey.hint')}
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

      <Field label={t('flowEditor.note')}>
        <textarea
          className="textarea"
          value={draft.note ?? ''}
          onChange={(e) => patchDraft({ note: e.target.value })}
          placeholder={t('flowEditor.note.placeholder')}
          style={{ minHeight: 64 }}
        />
      </Field>

      <CheckRow
        checked={draft.optional ?? false}
        onChange={(checked) => patchDraft({ optional: checked })}
        label={t('flowEditor.skipOnError')}
        hint={t('flowEditor.skipOnError.hint')}
      />
      <CheckRow
        checked={draft.disabled ?? false}
        onChange={(checked) => patchDraft({ disabled: checked })}
        label={t('flowEditor.disableStep')}
        hint={t('flowEditor.disableStep.hint')}
      />
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Schrittliste
// ---------------------------------------------------------------------------

function describeStepForDisplay(step: Step): string {
  const base = describeStep(step, t, staticTp);
  // Bei Upload-Schritten den Slot-Namen anhängen, damit man in der Liste sofort
  // sieht, welcher Upload wohin gehört (z. B. STL- vs. 3MF-Box).
  if (step.type === 'upload' && step.slotName?.trim()) {
    return t('stepDesc.slot', { base: base, slot: step.slotName.trim() });
  }
  return base;
}

function SelectAllCheckbox(props: {
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t, tp, locale } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = props.indeterminate;
  }, [props.indeterminate]);

  return (
    <input
      ref={inputRef}
      type="checkbox"
      checked={props.checked}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.checked)}
      aria-label={t('flowEditor.selectAllAria')}
    />
  );
}

function StepList(props: {
  steps: Step[];
  busy: boolean;
  selectedStepIds: ReadonlySet<string>;
  onToggleSelected: (stepId: string, selected: boolean) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMoveSelected: (delta: -1 | 1) => void;
  onDeleteSelected: () => void;
  onEdit: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onToggleDisabled: (index: number) => void;
  onDelete: (stepId: string) => void;
  onAdd: () => void;
}) {
  const { t, tp, locale } = useI18n();
  if (props.steps.length === 0) {
    return (
      <EmptyState
        icon="↯"
        title={t('flowEditor.emptySteps.title')}
        text={t('flowEditor.emptySteps.text')}
        action={
          <button className="btn primary" onClick={props.onAdd}>
            {t('flowEditor.addStep')}</button>
        }
      />
    );
  }

  const selectedCount = props.steps.reduce(
    (count, step) => count + (props.selectedStepIds.has(step.id) ? 1 : 0),
    0,
  );
  const allSelected = props.steps.length > 0 && selectedCount === props.steps.length;
  const partiallySelected = selectedCount > 0 && !allSelected;
  const canMoveSelectedUp = props.steps.some(
    (step, index) =>
      index > 0 && props.selectedStepIds.has(step.id) && !props.selectedStepIds.has(props.steps[index - 1].id),
  );
  const canMoveSelectedDown = props.steps.some(
    (step, index) =>
      index < props.steps.length - 1 &&
      props.selectedStepIds.has(step.id) &&
      !props.selectedStepIds.has(props.steps[index + 1].id),
  );

  return (
    <div>
      <div className="fe-step-selection-bar">
        <label className="fe-select-all">
          <SelectAllCheckbox
            checked={allSelected}
            indeterminate={partiallySelected}
            onChange={(checked) => (checked ? props.onSelectAll() : props.onClearSelection())}
          />
          <span>{t('flowEditor.selectAll')}</span>
        </label>

        {selectedCount > 0 && (
          <div className="fe-step-selection-actions">
            <span className="fe-step-selection-count">{tp('count.selected', selectedCount)}</span>
            <button
              className="btn ghost small"
              onClick={() => props.onMoveSelected(-1)}
              disabled={props.busy || !canMoveSelectedUp}
              title={t('flowEditor.moveSelectedUp')}
              aria-label={t('flowEditor.moveSelectedUp')}
            >
              ↑
            </button>
            <button
              className="btn ghost small"
              onClick={() => props.onMoveSelected(1)}
              disabled={props.busy || !canMoveSelectedDown}
              title={t('flowEditor.moveSelectedDown')}
              aria-label={t('flowEditor.moveSelectedDown')}
            >
              ↓
            </button>
            <button className="btn danger small" onClick={props.onDeleteSelected} disabled={props.busy}>
              {t('common.delete')}</button>
            <button className="btn ghost small" onClick={props.onClearSelection}>
              {t('flowEditor.clearSelection')}</button>
          </div>
        )}
      </div>

      <div className="step-list">
        {props.steps.map((step, index) => {
          const desc = describeStepForDisplay(step);
          const reviewNote = splitRecorderReviewNote(step.note);
          const visibleNote = reviewNote.visibleNote;
          const reviewTitle =
            step.type === 'upload'
              ? t('flowEditor.reviewUpload')
              : t('flowEditor.reviewFixedText');
          const isSelected = props.selectedStepIds.has(step.id);
          return (
            <div
              key={step.id}
              className={`step-item${step.disabled ? ' disabled' : ''}${isSelected ? ' fe-step-selected' : ''}`}
            >
              <input
                className="fe-step-checkbox"
                type="checkbox"
                checked={isSelected}
                onChange={(e) => props.onToggleSelected(step.id, e.target.checked)}
                title={t('flowEditor.selectStep')}
                aria-label={t('flowEditor.selectStepNumber', { number: index + 1 })}
              />
              <div className="step-num">{index + 1}</div>
              <div className={stepTypeClass(step.type)}>{stepTypeLabel(step.type, t)}</div>
              <div className="step-desc" title={`${desc}${visibleNote ? ` — ${visibleNote}` : ''}`}>
                {desc}
                {visibleNote && <span className="faint"> · {visibleNote}</span>}
              </div>
              <div className="fe-step-flags">
                {reviewNote.needsReview && (
                  <span title={reviewTitle}>
                    <Badge color="amber">{t('common.review')}</Badge>
                  </span>
                )}
                {step.optional && <Badge color="amber">{t('common.optional')}</Badge>}
                {step.type === 'click' && step.isSubmit && <Badge color="red">{t('common.submit')}</Badge>}
                {step.disabled && <Badge>{t('common.disabled')}</Badge>}
              </div>
              <div className="step-actions">
                <button className="btn ghost small" onClick={() => props.onEdit(index)}>
                  {t('common.edit')}</button>
                <button className="btn ghost small" onClick={() => props.onDuplicate(index)} disabled={props.busy}>
                  {t('common.duplicate')}</button>
                <button
                  className="btn ghost small"
                  onClick={() => props.onMove(index, -1)}
                  disabled={props.busy || index === 0}
                  title={t('flowEditor.moveStepUp')}
                  aria-label={t('flowEditor.moveStepUp')}
                >
                  ↑
                </button>
                <button
                  className="btn ghost small"
                  onClick={() => props.onMove(index, 1)}
                  disabled={props.busy || index === props.steps.length - 1}
                  title={t('flowEditor.moveStepDown')}
                  aria-label={t('flowEditor.moveStepDown')}
                >
                  ↓
                </button>
                <button className="btn ghost small" onClick={() => props.onToggleDisabled(index)} disabled={props.busy}>
                  {step.disabled ? t('common.activate') : t('common.deactivate')}
                </button>
                <button className="btn danger small" onClick={() => props.onDelete(step.id)} disabled={props.busy}>
                  {t('common.delete')}</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddStepModal(props: { onClose: () => void; onSelect: (type: StepType) => void }) {
  const { t, tp, locale } = useI18n();
  return (
    <Modal title={t('flowEditor.addStepModal.title')} onClose={props.onClose} wide>
      <p className="muted mb-16">{t('flowEditor.addStepModal.text')}</p>
      <div className="fe-step-type-grid">
        {STEP_TYPES.map((type) => (
          <button key={type} className="fe-step-type-choice" onClick={() => props.onSelect(type)}>
            <span className={stepTypeClass(type)}>{stepTypeLabel(type, t)}</span>
            <span className="fe-step-type-hint">{stepTypeHintText(type)}</span>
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
  settingsDirty: boolean;
  testRunBusy: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const { t, tp, locale } = useI18n();
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [props.events.length]);

  return (
    <>
      <h3 className="section-title">{t('flowEditor.recorder.title')}</h3>
      <div className="card">
        <div className="flex-between gap-12 wrap">
          <div className="grow">
            <div className="card-title">{t('flowEditor.recorder.cardTitle')}</div>
            <div className="card-meta">
              {t('flowEditor.recorder.cardText')}</div>
          </div>
          {props.recording ? (
            <button className="btn danger" onClick={props.onStop} disabled={props.busy}>
              {props.busy ? <Spinner /> : null} {t('flowEditor.recorder.stop')}</button>
          ) : (
            <button
              className="btn primary"
              onClick={props.onStart}
              disabled={props.busy || props.testRunBusy}
              title={props.testRunBusy ? t('flowEditor.recorder.noWhileTest') : undefined}
            >
              {props.busy ? <Spinner /> : null} {t('flowEditor.recorder.title')}</button>
          )}
        </div>

        {props.settingsDirty && (
          <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
            {t('flowEditor.recorder.unsavedStartUrl')}</div>
        )}
        {props.testRunBusy && !props.recording && (
          <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
            {t('flowEditor.recorder.noWhileTestSentence')}</div>
        )}

        {props.recording && (
          <div className="fe-recording-banner mt-16">
            <span className="fe-rec-dot" />
            <div>
              <div style={{ color: 'var(--red)', fontWeight: 700 }}>
                {t('flowEditor.recorder.running')}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {t('flowEditor.recorder.runningHint')}</div>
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
                {props.recording ? t('flowEditor.recorder.live') : t('flowEditor.recorder.lastEvents')} · {staticTp('count.event', props.events.length)}
              </div>
            </div>
            <div className="log-view" ref={logRef}>
              {props.events.length === 0 ? (
                <div className="log-line info">
                  <span className="msg">{t('flowEditor.recorder.noEvents')}</span>
                </div>
              ) : (
                props.events.map((ev, index) => (
                  <div className="log-line info" key={`${ev.at}-${index}`}>
                    <span className="time">{formatTime(ev.at)}</span>
                    <span className="fe-log-meta">{recorderKindLabel(ev.kind)}</span>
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
  datasetId?: string;
  siteId: string;
  flowId: string;
  loginId?: string;
  notBeforeMs: number;
}

const NO_DATASET_VALUE = '__multifile_no_dataset__';

function TestRunSection(props: {
  open: boolean;
  onToggle: () => void;
  datasets: Dataset[];
  siteId: string;
  flowId: string;
  steps: Step[];
  loginId?: string;
  flowAutoSubmit: boolean;
  flowSaving: boolean;
  recording: boolean;
  onOpenDatasets: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t, tp, locale } = useI18n();
  // null = Auswahl wurde noch nicht initialisiert; NO_DATASET_VALUE ist eine
  // bewusste Nutzerwahl und darf durch späteres Nachladen nicht überschrieben werden.
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [autoSubmit, setAutoSubmit] = useState(props.flowAutoSubmit);
  const [browserVisibility, setBrowserVisibility] = useState<BrowserVisibility>('default');
  const [run, setRun] = useState<PublishRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [aborting, setAborting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const runFilter = useRef<ActiveRunFilter | null>(null);
  const startingRef = useRef(false);
  const abortingRef = useRef(false);
  const logRef = useRef<HTMLDivElement | null>(null);
  const runPanelRef = useRef<HTMLDivElement | null>(null);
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
    setSelectedDatasetId((current) => {
      if (props.datasets.length === 0) return NO_DATASET_VALUE;
      if (current === NO_DATASET_VALUE) return current;
      if (current && props.datasets.some((dataset) => dataset.id === current)) return current;
      return props.datasets[0].id;
    });
  }, [props.datasets]);

  useEffect(() => {
    const off = window.multifile.onRunUpdate((incoming) => {
      const filter = runFilter.current;
      if (!filter) return;

      const matchesKnownId = !!filter.id && incoming.id === filter.id;
      const matchesCandidate =
        !filter.id &&
        (incoming.datasetId ?? undefined) === filter.datasetId &&
        incoming.siteId === filter.siteId &&
        incoming.flowId === filter.flowId &&
        (!filter.loginId || incoming.loginId === filter.loginId) &&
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
  const busy = starting || active;

  useEffect(() => {
    props.onBusyChange(busy);
  }, [busy, props.onBusyChange]);

  useEffect(() => {
    return () => props.onBusyChange(false);
  }, [props.onBusyChange]);

  useEffect(() => {
    if (!starting && !run && !runError) return;
    const timer = window.setTimeout(() => {
      runPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 70);
    return () => window.clearTimeout(timer);
  }, [starting, run?.id, runError]);

  // Solange der Initialisierungs-Effekt noch nicht gelaufen ist, bereits die
  // sichtbar sinnvolle Auswahl verwenden (erster Eintrag bzw. „ohne Eintrag“).
  const effectiveSelectedDatasetId =
    selectedDatasetId ?? (props.datasets.length > 0 ? props.datasets[0].id : NO_DATASET_VALUE);
  const realSelectedDatasetId =
    effectiveSelectedDatasetId !== NO_DATASET_VALUE ? effectiveSelectedDatasetId : null;
  const firstDatasetStepIndex = props.steps.findIndex((step) => !step.disabled && stepUsesDataset(step));
  const datasetMissingForFlow = !realSelectedDatasetId && firstDatasetStepIndex >= 0;

  const startRun = async () => {
    if (startingRef.current || active) return;

    if (props.flowSaving || props.recording) {
      setRunError(props.flowSaving ? t('flowEditor.test.flowSaving') : t('flowEditor.test.noWhileRecording'));
      return;
    }
    if (datasetMissingForFlow) {
      // Nicht stumm bleiben: Der Grund steht sofort im Panel. Die Engine
      // liefert dieselbe klare Fehlermeldung auch bei direkten API-Läufen.
      setRun(null);
      setRunError(t('flowEditor.test.datasetRequired', { number: firstDatasetStepIndex + 1 }));
      return;
    }

    startingRef.current = true;
    runFilter.current = {
      datasetId: realSelectedDatasetId ?? undefined,
      siteId: props.siteId,
      flowId: props.flowId,
      loginId: props.loginId,
      notBeforeMs: Date.now(),
    };
    setRun(null);
    setRunError(null);
    setStarting(true);

    try {
      const result = await window.multifile.runFlow(realSelectedDatasetId, props.siteId, props.flowId, {
        autoSubmit,
        keepOpen: true,
        loginId: props.loginId,
        headlessOverride: browserVisibilityToOverride(browserVisibility),
        // Testläufe aus dem Editor lösen keine Push-Benachrichtigungen aus.
        isTestRun: true,
      });
      if (runFilter.current) runFilter.current.id = result.id;
      if (mounted.current) setRun(result);
    } catch (err) {
      runFilter.current = null;
      if (mounted.current) setRunError(t('errors.testRunStart', { error: errorText(err) }));
    } finally {
      startingRef.current = false;
      if (mounted.current) setStarting(false);
    }
  };

  const abort = async () => {
    if (!run || !isActiveRun(run) || abortingRef.current) return;
    abortingRef.current = true;
    setAborting(true);
    setRunError(null);
    try {
      await window.multifile.abortRun(run.id);
    } catch (err) {
      setRunError(t('errors.abort', { error: errorText(err) }));
    } finally {
      abortingRef.current = false;
      setAborting(false);
    }
  };

  const status = run ? runStatusMeta(run.status) : starting ? { label: t('status.starting'), color: 'blue' as const } : null;
  const selectedDataset = realSelectedDatasetId
    ? props.datasets.find((dataset) => dataset.id === realSelectedDatasetId)
    : undefined;
  const selectValue = effectiveSelectedDatasetId;
  const startDisabled = starting || active || props.flowSaving || props.recording;
  const startTitle = props.flowSaving
    ? t('flowEditor.test.flowSavingTitle')
    : props.recording
      ? t('flowEditor.test.noWhileRecordingTitle')
      : datasetMissingForFlow
        ? t('flowEditor.test.datasetRequired', { number: firstDatasetStepIndex + 1 })
        : undefined;

  return (
    <div className="card">
      <div className="card-header fe-test-header" onClick={props.onToggle}>
        <div>
          <div className="card-title">{t('flowEditor.testRun')}</div>
          <div className="card-meta">{t('flowEditor.test.subtitle')}</div>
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
            {props.open ? t('common.collapse') : t('common.expand')}
          </button>
        </div>
      </div>

      {props.open && (
        <div className="mt-16">
          <div className="form-row">
            <Field label={t('flowEditor.test.chooseEntry')}>
              <select
                className="select"
                value={selectValue}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                disabled={starting || active}
              >
                <option value={NO_DATASET_VALUE}>{t('flowEditor.test.noEntry')}</option>
                {props.datasets.map((dataset) => (
                  <option key={dataset.id} value={dataset.id}>
                    {dataset.title || t('common.noTitle')} ({staticTp('count.file', dataset.files.length)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('flowEditor.test.autoSubmit')}>
              <CheckRow
                checked={autoSubmit}
                onChange={setAutoSubmit}
                label={t('flowEditor.test.autoSubmit.click')}
                hint={t('flowEditor.test.autoSubmit.hint')}
                disabled={starting || active}
              />
            </Field>
            <Field label={t('flowEditor.test.browserVisibility')} hint={t('flowEditor.test.browserVisibilityHint')}>
              <BrowserVisibilitySelect
                value={browserVisibility}
                onChange={setBrowserVisibility}
                disabled={starting || active}
              />
            </Field>
          </div>

          {props.datasets.length === 0 && (
            <div className="notice-box info mb-8" role="note">
              <div>{t('flowEditor.test.noEntries.text')}</div>
              <div className="mt-8">
                <button type="button" className="btn small" onClick={props.onOpenDatasets}>
                  {t('flowEditor.test.openForms')}
                </button>
              </div>
            </div>
          )}

          {selectedDataset && (
            <div className="faint mb-8">
              {t('flowEditor.test.chosen', {
                title: selectedDataset.title || t('common.noTitle'),
                tags: staticTp('count.tag', selectedDataset.tags.length),
                files: staticTp('count.file', selectedDataset.files.length),
              })}
            </div>
          )}

          {!realSelectedDatasetId && (
            <div className={`notice-box ${datasetMissingForFlow ? 'warning' : 'info'} mb-8`} role="note">
              {datasetMissingForFlow
                ? t('flowEditor.test.datasetRequired', { number: firstDatasetStepIndex + 1 })
                : t('flowEditor.test.noEntryHint')}
            </div>
          )}

          <div className="flex gap-8 wrap mb-16">
            <button
              className="btn primary"
              onClick={() => void startRun()}
              disabled={startDisabled}
              title={startTitle}
            >
              {starting && !run ? (
                <>
                  <Spinner /> {t('flowEditor.test.starting')}
                </>
              ) : active ? (
                <>
                  <Spinner /> {t('flowEditor.test.running')}
                </>
              ) : (
                t('flowEditor.test.start')
              )}
            </button>
            {run && active && (
              <button className="btn danger" onClick={() => void abort()} disabled={aborting}>
                {aborting ? (
                  <>
                    <Spinner /> {t('flowEditor.test.aborting')}
                  </>
                ) : (
                  t('flowEditor.test.abort')
                )}
              </button>
            )}
          </div>

          {props.flowSaving && <div className="faint mb-8">{t('flowEditor.test.flowSaving')}</div>}
          {props.recording && <div className="faint mb-8">{t('flowEditor.test.noWhileRecording')}</div>}

          {runError && <ErrorBox message={runError} onClose={() => setRunError(null)} />}
          {run?.errorMessage && <ErrorBox message={run.errorMessage} />}

          {(starting || run) && (
            <div ref={runPanelRef}>
              <div className="flex gap-8 wrap mb-8 flex-center">
                <Badge color={status?.color}>{status?.label}</Badge>
                {run ? (
                  <span className="faint">
                    {t('flowEditor.test.runStarted', {
                      id: run.id.slice(0, 8),
                      date: new Date(run.startedAt).toLocaleString(currentLocale()),
                    })}
                  </span>
                ) : (
                  <span className="faint flex-center gap-8">
                    <Spinner /> {t('flowEditor.test.startingHint')}
                  </span>
                )}
              </div>
              <div className="log-view" ref={logRef}>
                {!run || run.log.length === 0 ? (
                  <div className="log-line info">
                    <span className="msg">{run ? t('flowEditor.test.noLogs') : t('flowEditor.test.startingHint')}</span>
                  </div>
                ) : (
                  run.log.map((entry, index) => {
                    const stepLabel = entry.stepIndex >= 0 ? t('common.stepNumber', { number: entry.stepIndex + 1 }) : t('common.start');
                    return (
                      <div className={`log-line ${entry.status}`} key={`${entry.at}-${entry.stepId}-${index}`}>
                        <span className="time">{formatTime(entry.at)}</span>
                        <span className="fe-log-meta">{stepLabel}</span>
                        <span className="msg">
                          {entry.message ?? stepTypeLabel(entry.stepType, t)}
                          {entry.durationMs !== undefined && <span className="faint"> · {entry.durationMs} ms</span>}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              {run && Object.keys(run.captured).length > 0 && (
                <div className="mt-8">
                  <div className="faint mb-8">{t('flowEditor.test.captured')}</div>
                  {Object.entries(run.captured).map(([key, value]) => (
                    <div className="file-pill mb-8" key={key} style={{ marginRight: 6 }}>
                      <span className="kind">{key}</span>
                      <span className="mono fe-captured-value">{value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
  const { t, tp, locale } = useI18n();
  const { nav, siteId, flowId } = props;

  const [loading, setLoading] = useState(true);
  const [site, setSite] = useState<Site | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [logins, setLogins] = useState<SiteLogin[]>([]);
  const [selectedLoginId, setSelectedLoginId] = useState('');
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
  const [selectedStepIds, setSelectedStepIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [deleteStepIds, setDeleteStepIds] = useState<string[] | null>(null);

  const [testOpen, setTestOpen] = useState(false);
  const [testRunBusy, setTestRunBusy] = useState(false);
  const testSectionRef = useRef<HTMLDivElement | null>(null);

  const flowRef = useRef<Flow | null>(null);
  const persistedFlowRef = useRef<Flow | null>(null);
  const flowRevisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recordingRef = useRef(false);
  const recordingBusyRef = useRef(false);
  const deletingStepRef = useRef(false);
  const settingsSavedTimerRef = useRef<number | null>(null);
  const testScrollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    flowRef.current = flow;
  }, [flow]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  const selectedLoginIdRef = useRef('');
  useEffect(() => {
    selectedLoginIdRef.current = selectedLoginId;
  }, [selectedLoginId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (settingsSavedTimerRef.current !== null) window.clearTimeout(settingsSavedTimerRef.current);
      if (testScrollTimerRef.current !== null) window.clearTimeout(testScrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if ((flow?.steps.length ?? 0) > 0) setTestOpen(true);
  }, [flow?.steps.length]);

  // Site, Flow und Einträge laden
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSite(null);
    setFlow(null);
    setDatasets([]);
    setLogins([]);
    setSelectedLoginId('');
    flowRef.current = null;
    persistedFlowRef.current = null;
    setEditing(null);
    setSelectedStepIds(new Set<string>());
    setDeleteStepIds(null);
    setAddStepOpen(false);
    setTestOpen(false);
    setRecording(false);
    setRecordingBusy(false);
    setRecordedEvents([]);
    setRecorderMessage(null);
    recordingBusyRef.current = false;

    void (async () => {
      try {
        const [sites, datasetList, loginList] = await Promise.all([
          window.multifile.listSites(),
          window.multifile.listDatasets(),
          window.multifile.listLogins(siteId),
        ]);
        if (cancelled) return;

        const foundSite = sites.find((s) => s.id === siteId) ?? null;
        const foundFlow = foundSite?.flows.find((f) => f.id === flowId) ?? null;
        setDatasets(datasetList);
        setLogins(loginList);
        setSelectedLoginId((loginList.find((login) => login.isDefault) ?? loginList[0])?.id ?? '');

        if (!foundSite) throw new Error(t('flowEditor.siteMissing'));
        if (!foundFlow) throw new Error(t('flowEditor.flowMissing'));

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

  // Die Mehrfachauswahl speichert ausschließlich Schritt-IDs. Dadurch bleibt sie
  // beim Umsortieren stabil und wird hier nur bereinigt, wenn Einträge wirklich
  // aus dem Ablauf verschwunden sind.
  useEffect(() => {
    const existingIds = new Set((flow?.steps ?? []).map((step) => step.id));
    setSelectedStepIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (existingIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [flow?.steps]);

  // Live-Recorder-Events abonnieren. Wichtig: Cleanup beim Unmount.
  useEffect(() => {
    const off = window.multifile.onRecorderEvent((eventSiteId, eventLoginId, ev) => {
      if (eventSiteId !== siteId || eventLoginId !== selectedLoginIdRef.current || !recordingRef.current) return;
      setRecordedEvents((prev) => [...prev, ev]);
    });
    return off;
  }, [siteId]);

  // Läuft beim Verlassen der Ansicht (oder beim Flow-/Seitenwechsel) noch eine
  // Aufnahme, die Main-Prozess-Session sauber beenden. Events gehen dann verloren,
  // aber UI und Main-Prozess bleiben konsistent.
  useEffect(() => {
    return () => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      void window.multifile.stopRecording(siteId, selectedLoginIdRef.current || undefined).catch(() => undefined);
    };
  }, [siteId, flowId]);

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
        setError(t('errors.flowSave', { error: errorText(err) }));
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

  const toggleStepSelection = (stepId: string, selected: boolean) => {
    setSelectedStepIds((prev) => {
      const next = new Set(prev);
      if (selected) next.add(stepId);
      else next.delete(stepId);
      return next;
    });
  };

  const selectAllSteps = () => {
    const current = flowRef.current;
    if (!current) return;
    setSelectedStepIds(new Set(current.steps.map((step) => step.id)));
  };

  const clearStepSelection = () => {
    setSelectedStepIds(new Set<string>());
  };

  const requestDeleteSelected = () => {
    const current = flowRef.current;
    if (!current) return;
    // In der sichtbaren Reihenfolge löschen, damit Dialog und Daten konsistent bleiben.
    const orderedIds = current.steps.filter((step) => selectedStepIds.has(step.id)).map((step) => step.id);
    if (orderedIds.length > 0) setDeleteStepIds(orderedIds);
  };

  const saveSettings = async () => {
    const current = flowRef.current;
    if (!current) return;
    if (!settings.name.trim()) {
      setError(t('validation.flowNameRequired'));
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
    if (ok && mountedRef.current) {
      // Wenn der Nutzer während des Speicherns bereits weitergetippt hat,
      // diese neueren Eingaben nicht wieder überschreiben.
      setSettings((current) =>
        current.name === settings.name && current.startUrl === settings.startUrl && current.autoSubmit === settings.autoSubmit
          ? cleaned
          : current,
      );
      setSettingsSavedMessage(t('flowEditor.settings.saved'));
      if (settingsSavedTimerRef.current !== null) window.clearTimeout(settingsSavedTimerRef.current);
      settingsSavedTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setSettingsSavedMessage(null);
        settingsSavedTimerRef.current = null;
      }, 2500);
    }
  };

  const startRecording = async () => {
    const current = flowRef.current;
    if (!current || recording || recordingBusyRef.current || testRunBusy) return;

    setError(null);
    setRecorderMessage(null);
    setRecordedEvents([]);
    recordingRef.current = true;
    setRecording(true);
    recordingBusyRef.current = true;
    setRecordingBusy(true);

    try {
      await window.multifile.startRecording(siteId, current.startUrl, selectedLoginIdRef.current || undefined);
      // Wenn während des Starts die Ansicht verlassen wurde, hat der Cleanup
      // bereits gestoppt. Die möglicherweise gerade erst geöffnete Session dann
      // sofort wieder schließen.
      if (!recordingRef.current) {
        void window.multifile.stopRecording(siteId, selectedLoginIdRef.current || undefined).catch(() => undefined);
        return;
      }
    } catch (err) {
      recordingRef.current = false;
      setRecording(false);
      setError(t('errors.recordingStart', { error: errorText(err) }));
    } finally {
      recordingBusyRef.current = false;
      setRecordingBusy(false);
    }
  };

  const stopRecording = async () => {
    if (!recording || recordingBusyRef.current) return;
    recordingBusyRef.current = true;
    setRecordingBusy(true);
    setError(null);

    try {
      const returnedEvents = await window.multifile.stopRecording(siteId, selectedLoginIdRef.current || undefined);
      recordingRef.current = false;
      setRecording(false);

      // Das Main-Backend liefert die bereits nachbearbeitete, maßgebliche
      // Event-Liste (z. B. ohne Doppelklick-Noise). Nur diese wird umgewandelt.
      const events = returnedEvents;
      setRecordedEvents(events);

      const prepared = prepareRecordedSteps(recorderEventsToSteps(events));
      const newSteps = prepared.steps;
      if (newSteps.length === 0) {
        setRecorderMessage({
          kind: 'warning',
          text: t('flowEditor.recorder.noneDetected'),
        });
        return;
      }

      const current = flowRef.current;
      if (!current) return;
      const mergedSteps = current.steps.length === 0 ? newSteps : [...current.steps, ...newSteps];
      const ok = await persistFlow({ ...current, steps: mergedSteps });
      if (ok) {
        const submitHint = prepared.submitMarked
          ? t('flowEditor.recorder.submitHint')
          : '';
        setRecorderMessage({
          kind: 'success',
          text: t('flowEditor.recorder.finished', {
            steps: staticTp('count.step', newSteps.length),
            action: current.steps.length === 0 ? t('flowEditor.recorder.action.adopted') : t('flowEditor.recorder.action.appended'),
            submitHint,
          }),
        });
      }
    } catch (err) {
      setError(t('errors.recordingStop', { error: errorText(err) }));
    } finally {
      recordingBusyRef.current = false;
      setRecordingBusy(false);
    }
  };

  const openTestRun = () => {
    setTestOpen(true);
    if (testScrollTimerRef.current !== null) window.clearTimeout(testScrollTimerRef.current);
    testScrollTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) testSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      testScrollTimerRef.current = null;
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
    const cleanedStep = withoutRecorderReviewMarker(updated);
    return updateSteps((steps) => {
      const next = [...steps];
      if (editing.index === null) {
        next.push(cleanedStep);
      } else {
        const originalIndex = next.findIndex((s) => s.id === editing.step.id);
        if (originalIndex >= 0) next[originalIndex] = cleanedStep;
        else next.push(cleanedStep);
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

  const moveSelectedSteps = async (delta: -1 | 1) => {
    const idsToMove = new Set(selectedStepIds);
    if (idsToMove.size === 0) return;

    await updateSteps((steps) => {
      const next = [...steps];
      let changed = false;

      if (delta === -1) {
        // Von oben nach unten tauschen, damit zusammenhängende Auswahlblöcke
        // ihre Reihenfolge behalten und als Gruppe wandern.
        for (let index = 1; index < next.length; index++) {
          if (!idsToMove.has(next[index].id) || idsToMove.has(next[index - 1].id)) continue;
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          changed = true;
        }
      } else {
        // Beim Abwärtsbewegen spiegelverkehrt von unten nach oben arbeiten.
        for (let index = next.length - 2; index >= 0; index--) {
          if (!idsToMove.has(next[index].id) || idsToMove.has(next[index + 1].id)) continue;
          [next[index], next[index + 1]] = [next[index + 1], next[index]];
          changed = true;
        }
      }

      return changed ? next : steps;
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
    if (!deleteStepIds || deleteStepIds.length === 0 || deletingStepRef.current) return;
    deletingStepRef.current = true;
    const idsToDelete = new Set(deleteStepIds);
    // Optimistisch schließen; bei einem Speicherfehler wird die Schrittliste ohnehin zurückgerollt.
    setDeleteStepIds(null);
    try {
      await updateSteps((steps) => steps.filter((step) => !idsToDelete.has(step.id)));
    } finally {
      deletingStepRef.current = false;
    }
  };

  const settingsDirty =
    !!flow &&
    (settings.name !== flow.name || settings.startUrl !== flow.startUrl || settings.autoSubmit !== flow.autoSubmit);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 40 }}>
        <Spinner /> <span className="muted">{t('flowEditor.loading')}</span>
      </div>
    );
  }

  if (!site || !flow) {
    return (
      <div>
        <button className="btn ghost" onClick={nav.goBack}>
          {t('common.back')}</button>
        <div className="mt-16">{error ? <ErrorBox message={error} /> : null}</div>
        <EmptyState
          icon="?"
          title={t('flowEditor.notFound.title')}
          text={t('flowEditor.notFound.text')}
          action={
            <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
              {t('flowEditor.notFound.action')}</button>
          }
        />
      </div>
    );
  }

  const deleteStepIdSet = deleteStepIds ? new Set(deleteStepIds) : null;
  const deleteSteps = deleteStepIdSet ? flow.steps.filter((step) => deleteStepIdSet.has(step.id)) : [];
  const deleteStepIndex = deleteSteps.length === 1 ? flow.steps.findIndex((step) => step.id === deleteSteps[0].id) : -1;
  const deleteStep = deleteSteps.length === 1 ? deleteSteps[0] : undefined;
  const deleteDialogMessage =
    deleteStep && deleteStepIndex >= 0
      ? t('confirm.deleteStep', { number: deleteStepIndex + 1, description: describeStepForDisplay(deleteStep) })
      : t('confirm.deleteSteps', { count: deleteSteps.length });

  return (
    <div>
      <style>{FLOW_EDITOR_CSS}</style>

      <div className="page-header">
        <div className="flex gap-12" style={{ alignItems: 'flex-start' }}>
          <button className="btn ghost" onClick={nav.goBack}>
            {t('common.back')}</button>
          <div>
            <div className="page-title">{flow.name}</div>
            <div className="page-subtitle">
              {site.name} · {staticTp('count.step', flow.steps.length)}
              {savingFlow && <span> · {t('flowEditor.stepCountSaving')}</span>}
            </div>
          </div>
        </div>
        <div className="actions wrap">
          <button className="btn" onClick={() => setAddStepOpen(true)}>
            {t('flowEditor.addStep')}</button>
          <button className="btn" onClick={openTestRun}>
            {t('flowEditor.testRun')}</button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header mb-8">
          <div>
            <div className="card-title">{t('flowEditor.settings.title')}</div>
            <div className="card-meta">{t('flowEditor.settings.subtitle')}</div>
          </div>
          <div className="card-actions">
            {settingsDirty && <Badge color="amber">{t('flowEditor.settings.unsaved')}</Badge>}
            {!settingsDirty && settingsSavedMessage && <Badge color="green">{t('flowEditor.settings.savedBadge')}</Badge>}
            <button
              className="btn primary"
              onClick={() => void saveSettings()}
              disabled={!settingsDirty || savingFlow || !settings.name.trim()}
            >
              {savingFlow ? <Spinner /> : null} {t('common.save')}</button>
          </div>
        </div>
        <div className="grid-2">
          <Field label={t('sites.name')}>
            <input
              className="input"
              value={settings.name}
              onChange={(e) => {
                setSettings((prev) => ({ ...prev, name: e.target.value }));
                setSettingsSavedMessage(null);
              }}
              placeholder={t('siteDetail.flowName.placeholder')}
            />
          </Field>
          <Field label={t('siteDetail.startUrl')} hint={t('flowEditor.settings.startUrl.hint')}>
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
        <Field label={t('logins.editorLabel')}>
          <select
            className="select"
            value={selectedLoginId}
            onChange={(e) => setSelectedLoginId(e.target.value)}
            disabled={recording || testRunBusy}
          >
            {logins.map((login) => (
              <option key={login.id} value={login.id}>
                {login.name}{login.isDefault ? ` · ${t('logins.defaultBadge')}` : ''}
              </option>
            ))}
          </select>
        </Field>
        <CheckRow
          checked={settings.autoSubmit}
          onChange={(checked) => {
            setSettings((prev) => ({ ...prev, autoSubmit: checked }));
            setSettingsSavedMessage(null);
          }}
          label={t('flowEditor.settings.autoSubmit')}
          hint={t('flowEditor.settings.autoSubmit.hint')}
        />
      </div>

      <RecorderPanel
        recording={recording}
        busy={recordingBusy}
        events={recordedEvents}
        message={recorderMessage}
        settingsDirty={settingsDirty}
        testRunBusy={testRunBusy}
        onStart={() => void startRecording()}
        onStop={() => void stopRecording()}
      />

      <h3 className="section-title">{t('flowEditor.steps')}</h3>

      <StepList
        steps={flow.steps}
        busy={savingFlow}
        selectedStepIds={selectedStepIds}
        onToggleSelected={toggleStepSelection}
        onSelectAll={selectAllSteps}
        onClearSelection={clearStepSelection}
        onMoveSelected={(delta) => void moveSelectedSteps(delta)}
        onDeleteSelected={requestDeleteSelected}
        onEdit={(index) => {
          const step = flow.steps[index];
          if (step) setEditing({ step: withoutRecorderReviewMarker(cloneStep(step)), index });
        }}
        onDuplicate={(index) => void duplicateStep(index)}
        onMove={(index, delta) => void moveStep(index, delta)}
        onToggleDisabled={(index) => void toggleDisabled(index)}
        onDelete={(stepId) => setDeleteStepIds([stepId])}
        onAdd={() => setAddStepOpen(true)}
      />

      <div className="mt-24" ref={testSectionRef}>
        <TestRunSection
          open={testOpen}
          onToggle={() => setTestOpen((open) => !open)}
          datasets={datasets}
          siteId={siteId}
          flowId={flowId}
          steps={flow.steps}
          loginId={selectedLoginId || undefined}
          flowAutoSubmit={flow.autoSubmit}
          flowSaving={savingFlow}
          recording={recording}
          onOpenDatasets={() => nav.go({ view: 'forms' })}
          onBusyChange={setTestRunBusy}
        />
      </div>

      {addStepOpen && <AddStepModal onClose={() => setAddStepOpen(false)} onSelect={addStepOfType} />}

      {editing && (
        <StepEditModal
          step={editing.step}
          isNew={editing.index === null}
          siteId={siteId}
          startUrl={flow.startUrl}
          loginId={selectedLoginId || undefined}
          onClose={() => setEditing(null)}
          onSave={saveEditedStep}
        />
      )}

      {deleteSteps.length > 0 && (
        <ConfirmDialog
          title={deleteSteps.length === 1 ? t('flowEditor.deleteStep.title') : t('flowEditor.deleteSteps.title')}
          message={deleteDialogMessage}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setDeleteStepIds(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
