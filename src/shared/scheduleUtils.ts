import type { SchedulerSchedule } from './types';

/**
 * Gemeinsame Zeitplan-Logik für Main und Renderer.
 *
 * Die Funktionen sind bewusst rein und verwenden die lokale Systemzeit des
 * jeweiligen Prozesses. In der Electron-App laufen Main und Renderer auf dem
 * gleichen Rechner, daher ist die lokale Zeit interpretation auf beiden Seiten
 * identisch.
 */

export const MIN_SCHEDULER_INTERVAL_MINUTES = 5;

export type SchedulerScheduleValidationError =
  | 'timeInvalid'
  | 'weekdaysRequired'
  | 'intervalInvalid'
  | 'intervalTooSmall';

function cleanTime(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function cleanWeekdays(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result = [...new Set(value.filter((entry): entry is number =>
    typeof entry === 'number' && Number.isInteger(entry) && entry >= 0 && entry <= 6,
  ))].sort((a, b) => a - b);
  return result;
}

/**
 * Normalisiert persistierte/übergebene Zeitpläne, ohne Daten zu verlieren.
 * Fehlende Felder (Altbestand) werden als startup interpretiert. Unbekannte
 * Typen fallen beim Einlesen persistierter Daten ebenfalls auf startup zurück,
 * damit ältere oder extern geschriebene Bestände nicht verloren gehen; neue
 * API-Schreibzugriffe lehnen unbekannte Typen dagegen explizit ab. Für den
 * jeweiligen Typ irrelevante Felder werden nicht gespeichert.
 */
export function normalizeSchedulerSchedule(raw: unknown): SchedulerSchedule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { type: 'startup' };
  const source = raw as Partial<SchedulerSchedule>;
  const type = source.type === 'daily' || source.type === 'weekly' || source.type === 'interval' || source.type === 'startup'
    ? source.type
    : 'startup';

  if (type === 'daily') {
    return { type, time: cleanTime(source.time) };
  }
  if (type === 'weekly') {
    return {
      type,
      time: cleanTime(source.time),
      weekdays: cleanWeekdays(source.weekdays),
    };
  }
  if (type === 'interval') {
    return {
      type,
      intervalMinutes: typeof source.intervalMinutes === 'number' ? source.intervalMinutes : undefined,
    };
  }
  return { type: 'startup' };
}

/** Striktes HH:MM im 24-Stunden-Format (00:00 bis 23:59). */
export function parseScheduleTime(time: string | undefined): { hour: number; minute: number } | null {
  if (!time) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * Produktions-Validierung für UI und IPC. Die Timer-Engine selbst akzeptiert
 * zusätzlich positive Bruchteile von Minuten, damit technische Tests kurze
 * Intervalle nutzen können; die öffentliche Eingabe bleibt bei mindestens 5
 * Minuten.
 */
export function validateSchedulerSchedule(
  schedule: SchedulerSchedule,
  minIntervalMinutes: number = MIN_SCHEDULER_INTERVAL_MINUTES,
): SchedulerScheduleValidationError | null {
  if (schedule.type === 'startup') return null;

  if (schedule.type === 'daily' || schedule.type === 'weekly') {
    if (!parseScheduleTime(schedule.time)) return 'timeInvalid';
  }
  if (schedule.type === 'weekly' && (!schedule.weekdays || schedule.weekdays.length === 0)) {
    return 'weekdaysRequired';
  }
  if (schedule.type === 'interval') {
    const minutes = schedule.intervalMinutes;
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
      return 'intervalInvalid';
    }
    if (minutes < minIntervalMinutes) return 'intervalTooSmall';
  }
  return null;
}

function localDateAtTime(day: Date, hour: number, minute: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}

function validWeekdaySet(weekdays: number[] | undefined): Set<number> {
  return new Set((weekdays ?? []).filter((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 6));
}

/**
 * Berechnet die nächste Fälligkeit strikt in der Zukunft.
 *
 * Wichtige Semantik:
 * - startup-Jobs haben keine Timer-Fälligkeit und liefern null.
 * - Bereits verpasste Uhrzeiten werden nicht nachgeholt. Das gilt auch beim
 *   App-Neustart: eine heute bereits vorübergegangene daily/weekly-Zeit wird
 *   erst beim nächsten passenden Tag geplant.
 * - interval ohne lastRunAt startet erst ein volles Intervall ab einem stabilen
 *   Anker (bei gespeicherten Jobs updatedAt/createdAt). Mit lastRunAt wird der
 *   Rhythmus an der letzten Auslösung ausgerichtet; verstrichene Zwischenläufe
 *   werden nicht nachgeholt, sondern auf den nächsten zukünftigen Rhythmus-
 *   Punkt gerollt.
 *
 * Der optionale `intervalAnchorAt`-Parameter ist bewusst nur für interval
 * relevant. Er macht die erste Fälligkeit über Prozess-Neustarts hinweg
 * reproduzierbar, ohne einen zusätzlichen nextRunAt-Wert persistieren zu
 * müssen.
 */
export function nextScheduledRunAt(
  schedule: SchedulerSchedule,
  lastRunAt: string | undefined,
  from: Date = new Date(),
  intervalAnchorAt?: string,
): Date | null {
  const fromMs = from.getTime();
  if (!Number.isFinite(fromMs)) return null;

  if (schedule.type === 'daily' || schedule.type === 'weekly') {
    const time = parseScheduleTime(schedule.time);
    if (!time) return null;

    if (schedule.type === 'daily') {
      let candidate = localDateAtTime(from, time.hour, time.minute);
      if (candidate.getTime() <= fromMs) {
        candidate = localDateAtTime(
          new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1),
          time.hour,
          time.minute,
        );
      }
      return candidate;
    }

    const weekdays = validWeekdaySet(schedule.weekdays);
    if (weekdays.size === 0) return null;
    // offset 0 … 7 reicht immer: offset 7 ist derselbe Wochentag eine Woche später.
    for (let offset = 0; offset <= 7; offset += 1) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
      if (!weekdays.has(day.getDay())) continue;
      const candidate = localDateAtTime(day, time.hour, time.minute);
      if (candidate.getTime() > fromMs) return candidate;
    }
    return null;
  }

  if (schedule.type === 'interval') {
    const minutes = schedule.intervalMinutes;
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null;
    const intervalMs = Math.max(1, Math.round(minutes * 60_000));
    const lastMs = lastRunAt ? Date.parse(lastRunAt) : Number.NaN;
    const configuredAnchorMs = intervalAnchorAt ? Date.parse(intervalAnchorAt) : Number.NaN;
    const anchorMs = Number.isFinite(lastMs)
      ? lastMs
      : Number.isFinite(configuredAnchorMs)
        ? configuredAnchorMs
        : fromMs;
    let nextMs = anchorMs + intervalMs;
    if (nextMs <= fromMs) {
      const missedIntervals = Math.floor((fromMs - nextMs) / intervalMs) + 1;
      nextMs += missedIntervals * intervalMs;
    }
    return new Date(nextMs);
  }

  return null;
}
