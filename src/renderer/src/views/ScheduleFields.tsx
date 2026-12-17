import type { SchedulerSchedule, SchedulerScheduleType } from '@shared/types';
import { MIN_SCHEDULER_INTERVAL_MINUTES } from '@shared/scheduleUtils';
import { Field } from '../components';
import { useI18n } from '../i18n';

/**
 * Zeitplan-Editor für ScheduleType/Uhrzeit/Wochentage/Intervall — gemeinsam
 * genutzt von den Scheduler-Einstellungen und dem „Als Zeitplan speichern“-
 * Dialog im Veröffentlichen-Assistenten. Die Komponente verwaltet nur die
 * vier Zeitplan-Felder; Seite/Ablauf/Login/Eintrag bleiben Sache des Aufrufers.
 */

/** JS-Wochentage in europäischer Anzeigereihenfolge (0 bleibt Sonntag). */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const DEFAULT_SCHEDULE_TIME = '09:00';
export const DEFAULT_INTERVAL_MINUTES = '60';

export interface ScheduleDraft {
  scheduleType: SchedulerScheduleType;
  time: string;
  weekdays: number[];
  /** Als String im Draft, damit leere/unvollständige Eingaben validierbar bleiben */
  intervalMinutes: string;
}

export function defaultScheduleDraft(): ScheduleDraft {
  return {
    scheduleType: 'startup',
    time: DEFAULT_SCHEDULE_TIME,
    weekdays: [new Date().getDay()],
    intervalMinutes: DEFAULT_INTERVAL_MINUTES,
  };
}

export function buildScheduleFromDraft(draft: ScheduleDraft): SchedulerSchedule {
  if (draft.scheduleType === 'daily') {
    return { type: 'daily', time: draft.time.trim() };
  }
  if (draft.scheduleType === 'weekly') {
    return {
      type: 'weekly',
      time: draft.time.trim(),
      weekdays: [...new Set(draft.weekdays)].sort((a, b) => a - b),
    };
  }
  if (draft.scheduleType === 'interval') {
    const trimmed = draft.intervalMinutes.trim();
    return {
      type: 'interval',
      intervalMinutes: trimmed ? Number(trimmed) : Number.NaN,
    };
  }
  return { type: 'startup' };
}

export function safeIntlLocale(locale: string): string {
  try {
    new Intl.DateTimeFormat(locale);
    return locale;
  } catch {
    return 'de-DE';
  }
}

export function useWeekdayLabels(): { day: number; label: string }[] {
  const { locale } = useI18n();
  const intlLocale = safeIntlLocale(locale);
  const formatter = new Intl.DateTimeFormat(intlLocale, { weekday: 'short' });
  // 2024-01-07 war ein Sonntag; +day bildet dadurch exakt die JS-Wochentage ab.
  return WEEKDAY_ORDER.map((day) => ({
    day,
    label: formatter.format(new Date(2024, 0, 7 + day)),
  }));
}

export function ScheduleFieldsEditor(props: {
  draft: ScheduleDraft;
  onChange: (draft: ScheduleDraft) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const weekdayLabels = useWeekdayLabels();
  const { draft } = props;

  return (
    <>
      <Field label={t('settings.scheduler.scheduleType')}>
        <select
          className="select"
          value={draft.scheduleType}
          onChange={(event) => props.onChange({ ...draft, scheduleType: event.target.value as SchedulerScheduleType })}
        >
          <option value="startup">{t('settings.scheduler.scheduleType.startup')}</option>
          <option value="daily">{t('settings.scheduler.scheduleType.daily')}</option>
          <option value="weekly">{t('settings.scheduler.scheduleType.weekly')}</option>
          <option value="interval">{t('settings.scheduler.scheduleType.interval')}</option>
        </select>
      </Field>

      {(draft.scheduleType === 'daily' || draft.scheduleType === 'weekly') && (
        <Field label={t('settings.scheduler.time')}>
          <input
            className="input"
            type="time"
            value={draft.time}
            disabled={props.disabled}
            onChange={(event) => props.onChange({ ...draft, time: event.target.value })}
          />
        </Field>
      )}

      {draft.scheduleType === 'weekly' && (
        <Field label={t('settings.scheduler.weekdays')}>
          <div className="weekday-picker">
            {weekdayLabels.map(({ day, label }) => (
              <label className="weekday-option" key={day}>
                <input
                  type="checkbox"
                  checked={draft.weekdays.includes(day)}
                  disabled={props.disabled}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    props.onChange({
                      ...draft,
                      weekdays: checked
                        ? [...draft.weekdays, day]
                        : draft.weekdays.filter((entry) => entry !== day),
                    });
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </Field>
      )}

      {draft.scheduleType === 'interval' && (
        <Field
          label={t('settings.scheduler.intervalMinutes')}
          hint={t('settings.scheduler.intervalHint', { min: MIN_SCHEDULER_INTERVAL_MINUTES })}
        >
          <input
            className="input"
            type="number"
            min={MIN_SCHEDULER_INTERVAL_MINUTES}
            value={draft.intervalMinutes}
            disabled={props.disabled}
            onChange={(event) => props.onChange({ ...draft, intervalMinutes: event.target.value })}
          />
        </Field>
      )}
    </>
  );
}
