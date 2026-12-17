import type { Step, ValueSource, FileSource } from '@shared/types';
import { currentLocale, type PluralTranslateFn, type TranslateFn } from './i18n';

/** Menschenlesbare Kurzbeschreibung eines Flow-Schritts für Listen */
export function describeStep(step: Step, t: TranslateFn, tp: PluralTranslateFn, locale = currentLocale()): string {
  const target = 'target' in step ? step.target : undefined;
  const targetText = target?.label ?? target?.textSnippet ?? '';
  switch (step.type) {
    case 'navigate':
      return t('stepDesc.navigate', { url: step.url });
    case 'click':
      return t('stepDesc.click', { target: targetText || t('stepDesc.element') }) + (step.isSubmit ? t('stepDesc.click.submitSuffix') : '');
    case 'type':
      return t('stepDesc.type', { value: describeValue(step.source, t), target: targetText || t('stepDesc.field') });
    case 'press':
      return targetText
        ? t('stepDesc.press.inTarget', { key: step.key, target: targetText })
        : t('stepDesc.press', { key: step.key });
    case 'upload':
      return t('stepDesc.upload', { files: describeFiles(step.source, t, tp) });
    case 'select':
      return t('stepDesc.select', { value: describeValue(step.source, t), target: targetText || t('stepDesc.dropdown') });
    case 'check':
      return t(step.checked ? 'stepDesc.check.activate' : 'stepDesc.check.deactivate', {
        target: targetText || t('stepDesc.checkbox'),
      });
    case 'waitFor':
      return t('stepDesc.waitFor', { target: targetText || t('stepDesc.element') });
    case 'wait':
      return t('stepDesc.wait', { seconds: (step.ms / 1000).toLocaleString(locale) });
    case 'captureUrl':
      return t('stepDesc.captureUrl', { key: step.resultKey });
    case 'extractText':
      return t('stepDesc.extractText', { target: targetText || t('stepDesc.element'), key: step.resultKey });
    case 'assertText':
      return t('stepDesc.assertText', { target: targetText });
    case 'expectNavigation':
      return t('stepDesc.expectNavigation');
    case 'apiRequest':
      return t('stepDesc.apiRequest', {
        method: step.method,
        url: step.url.length > 60 ? step.url.slice(0, 60) + '…' : step.url,
      });
  }
}

export function describeValue(source: ValueSource, t: TranslateFn): string {
  switch (source.kind) {
    case 'fixed':
      return t('valueSource.fixedQuoted', { value: source.value.length > 30 ? source.value.slice(0, 30) + '…' : source.value });
    case 'prompt':
      return t('valueSource.prompt', { label: source.promptLabel });
    case 'datasetField': {
      const key = source.field.startsWith('custom:') ? source.field.slice(7) : source.field;
      const name = source.field.startsWith('custom:')
        ? key
        : t(`fields.standard.${key}` as Parameters<TranslateFn>[0]);
      return `[${name}]`;
    }
  }
}

export function describeFiles(source: FileSource, t: TranslateFn, tp: PluralTranslateFn): string {
  switch (source.kind) {
    case 'datasetImages':
      return t('fileSource.datasetImages');
    case 'datasetFiles':
      return t('fileSource.datasetFiles');
    case 'fixedFiles':
      return tp('count.fixedFile', source.paths.length);
    case 'datasetImageRole':
      return t('fileSource.imageRole', { role: t(`imageRole.${source.role}` as Parameters<TranslateFn>[0]) });
    case 'datasetKind':
      return t(`fileSource.datasetKind.${source.fileKind}` as Parameters<TranslateFn>[0]);
  }
}

export function stepTypeLabel(type: Step['type'], t: TranslateFn): string {
  return t(`stepTypes.${type}` as Parameters<TranslateFn>[0]);
}


export function stepTypeHint(type: Step['type'], t: TranslateFn): string {
  return t(`stepTypeHints.${type}` as Parameters<TranslateFn>[0]);
}

export function standardFieldLabel(key: string, fallback: string, t: TranslateFn): string {
  if (['title', 'shortDescription', 'description', 'tags', 'images', 'files'].includes(key)) {
    return t(`fields.standard.${key}` as Parameters<TranslateFn>[0]);
  }
  return fallback;
}
