import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import type { SchedulerJob, SchedulerJobInput, SchedulerSchedule } from '@shared/types';
import { normalizeSchedulerSchedule } from '@shared/scheduleUtils';
import { storage } from './storage';

/**
 * Zeitplan-Store: data/scheduler.json im selben einfachen JSON-Muster wie
 * sites.json/datasets.json. Die Datei enthält ausschließlich die Job-
 * Konfiguration; Läufe selbst landen weiterhin in data/runs.json.
 */

function schedulerFile(): string {
  return path.join(storage.dataDir, 'scheduler.json');
}

function cleanString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function normalizeInput(raw: unknown): (SchedulerJobInput & { schedule: SchedulerSchedule }) | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<SchedulerJobInput>;
  const siteId = cleanString(r.siteId);
  const flowId = cleanString(r.flowId);
  if (!siteId || !flowId) return null;

  const allLogins = r.allLogins === true;
  const loginId = allLogins ? undefined : cleanString(r.loginId);
  const datasetId = cleanString(r.datasetId);
  // Altbestand ohne schedule-Feld: exakt das bisherige Verhalten beibehalten.
  // normalizeSchedulerSchedule liefert dafür implizit type 'startup'; beim
  // nächsten Schreiben wird diese Migration persistent, bereits beim Lesen
  // ist sie für Engine/UI sichtbar.
  const schedule = normalizeSchedulerSchedule((r as { schedule?: unknown }).schedule);
  return {
    siteId,
    flowId,
    loginId,
    allLogins,
    datasetId,
    schedule,
    enabled: r.enabled !== false,
  };
}

function normalizeJob(raw: unknown): SchedulerJob | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = normalizeInput(raw);
  const r = raw as Partial<SchedulerJob>;
  const id = cleanString(r.id);
  if (!input || !id) return null;
  return {
    ...input,
    id,
    lastRunAt: cleanString(r.lastRunAt),
    createdAt: cleanString(r.createdAt) ?? new Date().toISOString(),
    updatedAt: cleanString(r.updatedAt) ?? new Date().toISOString(),
  };
}

function writeJobs(jobs: SchedulerJob[]): void {
  const file = schedulerFile();
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(jobs, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
}

export function listSchedulerJobs(): SchedulerJob[] {
  const file = schedulerFile();
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeJob).filter((job): job is SchedulerJob => job !== null);
  } catch (err) {
    const backup = `${file}.broken-${Date.now()}`;
    try {
      fs.copyFileSync(file, backup);
    } catch {
      // Das Original bleibt in jedem Fall unangetastet.
    }
    console.error('scheduler.json konnte nicht gelesen werden, Backup nach', backup, err);
    return [];
  }
}

export function getSchedulerJob(jobId: string): SchedulerJob | undefined {
  return listSchedulerJobs().find((job) => job.id === jobId);
}

export function insertSchedulerJob(input: SchedulerJobInput): SchedulerJob {
  const normalized = normalizeInput(input);
  if (!normalized) throw new Error('Ungültiger Zeitplan-Job');
  const now = new Date().toISOString();
  const job: SchedulerJob = {
    ...normalized,
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  const jobs = listSchedulerJobs();
  jobs.push(job);
  writeJobs(jobs);
  return job;
}

export function updateSchedulerJobRecord(job: SchedulerJob): SchedulerJob {
  const normalized = normalizeInput(job);
  if (!normalized || !cleanString(job.id)) throw new Error('Ungültiger Zeitplan-Job');
  const jobs = listSchedulerJobs();
  const index = jobs.findIndex((entry) => entry.id === job.id);
  if (index < 0) throw new Error(`Zeitplan-Job nicht gefunden: ${job.id}`);
  const next: SchedulerJob = {
    ...jobs[index],
    ...normalized,
    id: job.id,
    // lastRunAt ist Laufzeitstatus und darf durch ein fachliches Bearbeiten des
    // Jobs nicht verloren gehen. Ein explizit mitgegebener Wert wird dennoch
    // übernommen (Tests/Migrationen); ansonsten gewinnt der persistierte Stand.
    lastRunAt: cleanString(job.lastRunAt) ?? jobs[index].lastRunAt,
    updatedAt: new Date().toISOString(),
  };
  jobs[index] = next;
  writeJobs(jobs);
  return next;
}

/**
 * Markiert eine Timer-Auslösung. updatedAt wird hier bewusst nicht verändert:
 * Es beschreibt die letzte Konfigurationsänderung, während lastRunAt den
 * Laufzeitstatus dokumentiert. Das erleichtert außerdem das Nachvollziehen von
 * „wurde der Job seit seinem letzten Lauf editiert?“.
 */
export function markSchedulerJobTriggered(jobId: string, triggeredAt: string = new Date().toISOString()): SchedulerJob | undefined {
  const jobs = listSchedulerJobs();
  const index = jobs.findIndex((entry) => entry.id === jobId);
  if (index < 0) return undefined;
  jobs[index] = {
    ...jobs[index],
    lastRunAt: triggeredAt,
  };
  writeJobs(jobs);
  return jobs[index];
}

export function deleteSchedulerJobRecord(jobId: string): void {
  writeJobs(listSchedulerJobs().filter((job) => job.id !== jobId));
}
