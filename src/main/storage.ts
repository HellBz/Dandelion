import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import type { Dataset, FormTemplate, PublishRun, Site } from '@shared/types';

/**
 * Einfache JSON-Datei-Ablage im userData-Verzeichnis.
 * Struktur:
 *   userData/
 *     data/sites.json
 *     data/datasets.json
 *     data/runs.json
 *     datasets/<id>/…Dateien
 *     profiles/<siteId>/…Browser-Profil
 */
export class Storage {
  readonly root: string;
  readonly dataDir: string;
  readonly datasetsDir: string;
  readonly profilesDir: string;

  constructor() {
    this.root = app.getPath('userData');
    this.dataDir = path.join(this.root, 'data');
    this.datasetsDir = path.join(this.root, 'datasets');
    this.profilesDir = path.join(this.root, 'profiles');
    for (const d of [this.dataDir, this.datasetsDir, this.profilesDir]) {
      fs.mkdirSync(d, { recursive: true });
    }
  }

  private readJson<T>(file: string, fallback: T): T {
    try {
      if (!fs.existsSync(file)) return fallback;
      return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
    } catch (err) {
      const backup = file + '.broken-' + Date.now();
      try { fs.copyFileSync(file, backup); } catch { /* ignore */ }
      console.error('Korrupte JSON-Datei, Backup nach', backup, err);
      return fallback;
    }
  }

  private writeJson(file: string, data: unknown): void {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, file);
  }

  // ---- Sites -------------------------------------------------------------
  private get sitesFile() { return path.join(this.dataDir, 'sites.json'); }

  listSites(): Site[] {
    return this.readJson<Site[]>(this.sitesFile, []);
  }

  getSite(id: string): Site | undefined {
    return this.listSites().find((s) => s.id === id);
  }

  saveSite(site: Site): Site {
    const sites = this.listSites();
    const i = sites.findIndex((s) => s.id === site.id);
    if (i >= 0) sites[i] = site; else sites.push(site);
    this.writeJson(this.sitesFile, sites);
    return site;
  }

  deleteSite(id: string): void {
    this.writeJson(this.sitesFile, this.listSites().filter((s) => s.id !== id));
    const profile = this.profileDir(id);
    if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true });
  }

  profileDir(siteId: string): string {
    return path.join(this.profilesDir, siteId);
  }

  // ---- Formulare (Vorlagen) ----------------------------------------------
  private get formsFile() { return path.join(this.dataDir, 'forms.json'); }

  listForms(): FormTemplate[] {
    const forms = this.readJson<FormTemplate[]>(this.formsFile, []);
    if (forms.length === 0) {
      // Migration: bestehende Datensätze ohne Formular bekommen ein Standard-Formular
      const datasets = this.listDatasets();
      const needsMigration = datasets.length > 0 && datasets.some((d) => !d.formId);
      if (needsMigration) {
        const standard = this.createStandardForm();
        for (const ds of datasets) {
          if (!ds.formId) {
            ds.formId = standard.id;
            this.saveDataset(ds);
          }
        }
        return [standard];
      }
    }
    return forms;
  }

  /** Das Standard-Formular mit allen Standardfeldern (für Migration und als Startpunkt) */
  createStandardForm(): FormTemplate {
    const now = new Date().toISOString();
    const form: FormTemplate = {
      id: randomUUID(),
      name: 'Standard-Formular',
      description: 'Alle Felder — gut als Startpunkt zum Anpassen',
      fields: [
        { key: 'title', kind: 'text', label: 'Titel', required: true },
        { key: 'shortDescription', kind: 'text', label: 'Kurzbeschreibung' },
        { key: 'description', kind: 'longtext', label: 'Beschreibung' },
        { key: 'tags', kind: 'tags', label: 'Tags' },
        { key: 'images', kind: 'images', label: 'Bilder' },
        { key: 'files', kind: 'files', label: 'Dateien (STL, 3MF, G-Code)' },
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.saveForm(form);
    return form;
  }

  getForm(id: string): FormTemplate | undefined {
    return this.listForms().find((f) => f.id === id);
  }

  saveForm(form: FormTemplate): FormTemplate {
    const all = this.readJson<FormTemplate[]>(this.formsFile, []);
    const i = all.findIndex((f) => f.id === form.id);
    form.updatedAt = new Date().toISOString();
    if (i >= 0) all[i] = form; else all.push(form);
    this.writeJson(this.formsFile, all);
    return form;
  }

  deleteForm(id: string): void {
    const forms = this.readJson<FormTemplate[]>(this.formsFile, []);
    this.writeJson(this.formsFile, forms.filter((f) => f.id !== id));
  }

  // ---- Datasets ----------------------------------------------------------
  private get datasetsFile() { return path.join(this.dataDir, 'datasets.json'); }

  listDatasets(): Dataset[] {
    return this.readJson<Dataset[]>(this.datasetsFile, []);
  }

  getDataset(id: string): Dataset | undefined {
    return this.listDatasets().find((d) => d.id === id);
  }

  saveDataset(ds: Dataset): Dataset {
    const all = this.listDatasets();
    const i = all.findIndex((d) => d.id === ds.id);
    ds.updatedAt = new Date().toISOString();
    if (i >= 0) all[i] = ds; else all.push(ds);
    this.writeJson(this.datasetsFile, all);
    return ds;
  }

  deleteDataset(id: string): void {
    this.writeJson(this.datasetsFile, this.listDatasets().filter((d) => d.id !== id));
    const dir = this.datasetDirSafe(id);
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }

  /** IDs müssen UUID-artig sein — sonst wird nichts angelegt (Traversal-Schutz) */
  private assertValidId(id: string): void {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      throw new Error('Ungültige ID');
    }
  }

  private datasetDirSafe(id: string): string | null {
    try {
      this.assertValidId(id);
      return path.join(this.datasetsDir, id);
    } catch {
      return null;
    }
  }

  datasetDir(id: string): string {
    this.assertValidId(id);
    const dir = path.join(this.datasetsDir, id);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  /** Kopiert eine externe Datei in den Dataset-Ordner, gibt den neuen Dateinamen zurück */
  importFileIntoDataset(datasetId: string, sourcePath: string): string {
    const dir = this.datasetDir(datasetId);
    const base = path.basename(sourcePath);
    let target = base;
    let n = 1;
    while (fs.existsSync(path.join(dir, target))) {
      const ext = path.extname(base);
      target = `${path.basename(base, ext)}-${n++}${ext}`;
    }
    fs.copyFileSync(sourcePath, path.join(dir, target));
    return target;
  }

  /** Dateinamen werden flach im Dataset-Ordner gespeichert — keine Pfadbestandteile erlaubt */
  private assertPlainFileName(file: string): void {
    if (!file || file !== path.basename(file) || file.startsWith('.')) {
      throw new Error('Ungültiger Dateiname');
    }
  }

  removeFileFromDataset(datasetId: string, file: string): void {
    this.assertPlainFileName(file);
    const p = path.join(this.datasetDir(datasetId), file);
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  }

  datasetFilePath(datasetId: string, file: string): string {
    this.assertPlainFileName(file);
    return path.join(this.datasetDir(datasetId), file);
  }

  // ---- Runs --------------------------------------------------------------
  private get runsFile() { return path.join(this.dataDir, 'runs.json'); }

  listRuns(): PublishRun[] {
    return this.readJson<PublishRun[]>(this.runsFile, []);
  }

  saveRun(run: PublishRun): PublishRun {
    const all = this.listRuns();
    const i = all.findIndex((r) => r.id === run.id);
    if (i >= 0) all[i] = run; else all.unshift(run);
    // Historie auf 500 Einträge begrenzen
    this.writeJson(this.runsFile, all.slice(0, 500));
    return run;
  }

  deleteRun(id: string): void {
    this.writeJson(this.runsFile, this.listRuns().filter((r) => r.id !== id));
  }
}

export function newId(): string {
  return randomUUID();
}

export const storage = new Storage();
