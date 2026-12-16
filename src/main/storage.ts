import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { BUILT_IN_LANGUAGE_CODES } from '@shared/types';
import type { CustomLanguagePackage, Dataset, FormTemplate, PublishRun, Site, SiteLogin } from '@shared/types';

/**
 * Einfache JSON-Datei-Ablage im userData-Verzeichnis.
 * Struktur:
 *   userData/
 *     data/sites.json
 *     data/datasets.json
 *     data/runs.json
 *     data/logins.json
 *     datasets/<id>/…Dateien
 *     profiles/<siteId>/…Browser-Profil des migrierten Standard-Logins
 *     profiles/<siteId>/<loginId>/…Browser-Profil weiterer Logins
 *     languages/<code>.json  (importierte Sprachpakete)
 */
export class Storage {
  readonly root: string;
  readonly dataDir: string;
  readonly datasetsDir: string;
  readonly profilesDir: string;
  readonly languagesDir: string;

  constructor() {
    this.root = app.getPath('userData');
    this.dataDir = path.join(this.root, 'data');
    this.datasetsDir = path.join(this.root, 'datasets');
    this.profilesDir = path.join(this.root, 'profiles');
    this.languagesDir = path.join(this.root, 'languages');
    for (const d of [this.dataDir, this.datasetsDir, this.profilesDir, this.languagesDir]) {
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
    // Zugehörige Logins gehören vollständig zur Seite und werden mit entfernt.
    if (fs.existsSync(this.loginsFile)) {
      this.writeJson(this.loginsFile, this.listLogins().filter((login) => login.siteId !== id));
    }
    const profile = this.profileDir(id);
    if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true });
  }

  profileDir(siteId: string): string {
    return path.join(this.profilesDir, siteId);
  }

  // ---- Logins ------------------------------------------------------------
  private get loginsFile() { return path.join(this.dataDir, 'logins.json'); }

  /**
   * Liest alle Logins und führt beim ersten Kontakt die Alt-Migration durch:
   * Jede bereits vorhandene Seite erhält einen „Standard-Login“, der explizit
   * auf das frühere flache Profil profiles/<siteId> zeigt. Das Verzeichnis wird
   * bewusst nicht verschoben, weil Chrome sonst die bestehende Session verliert.
   */
  listLogins(): SiteLogin[] {
    const hadFile = fs.existsSync(this.loginsFile);
    const logins = this.readJson<SiteLogin[]>(this.loginsFile, []);
    if (hadFile) return logins;

    const now = new Date().toISOString();
    const migrated: SiteLogin[] = this.listSites().map((site) => ({
      id: randomUUID(),
      siteId: site.id,
      name: 'Standard-Login',
      createdAt: now,
      profilePath: site.id,
      isDefault: true,
    }));
    this.writeJson(this.loginsFile, migrated);
    return migrated;
  }

  listLoginsForSite(siteId: string): SiteLogin[] {
    return this.listLogins()
      .filter((login) => login.siteId === siteId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  getLogin(id: string): SiteLogin | undefined {
    return this.listLogins().find((login) => login.id === id);
  }

  saveLogin(login: SiteLogin): SiteLogin {
    const all = this.listLogins();
    const i = all.findIndex((entry) => entry.id === login.id);
    if (i >= 0) all[i] = login; else all.push(login);
    this.writeJson(this.loginsFile, all);
    return login;
  }

  /**
   * Stellt den Standard-Login einer Seite sicher. Neben der Alt-Migration deckt
   * das auch Sites ab, die intern direkt über storage.saveSite entstanden sind.
   * Neu erzeugte Logins nutzen den verschachtelten Standard-Pfad.
   */
  ensureDefaultLogin(siteId: string): SiteLogin | undefined {
    const site = this.getSite(siteId);
    if (!site) return undefined;
    const existing = this.listLoginsForSite(siteId);
    if (existing.length > 0) return existing.find((login) => login.isDefault) ?? existing[0];

    const now = new Date().toISOString();
    const login: SiteLogin = {
      id: randomUUID(),
      siteId,
      name: 'Standard-Login',
      createdAt: now,
      isDefault: true,
    };
    const all = this.listLogins();
    all.push(login);
    this.writeJson(this.loginsFile, all);
    return login;
  }

  getDefaultLogin(siteId: string): SiteLogin | undefined {
    return this.ensureDefaultLogin(siteId);
  }

  resolveLogin(siteId: string, loginId?: string): SiteLogin | undefined {
    if (loginId) {
      const login = this.getLogin(loginId);
      return login && login.siteId === siteId ? login : undefined;
    }
    return this.getDefaultLogin(siteId);
  }

  touchLogin(id: string): void {
    const login = this.getLogin(id);
    if (!login) return;
    login.lastUsedAt = new Date().toISOString();
    this.saveLogin(login);
  }

  /** Physisches Profil-Verzeichnis eines Logins, traversal-sicher aufgelöst. */
  loginProfileDir(login: SiteLogin): string {
    const relative = login.profilePath ?? `${login.siteId}/${login.id}`;
    if (path.isAbsolute(relative)) throw new Error('Ungültiger Profil-Pfad');
    const normalized = path.normalize(relative);
    if (normalized === '..' || normalized.startsWith(`..${path.sep}`)) {
      throw new Error('Ungültiger Profil-Pfad');
    }
    const root = path.resolve(this.profilesDir);
    const resolved = path.resolve(root, normalized);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      throw new Error('Ungültiger Profil-Pfad');
    }
    return resolved;
  }

  /**
   * Löscht Login-Datensatz und Profil. Beim migrierten flachen Standard-Profil
   * darf nicht einfach profiles/<siteId> rekursiv entfernt werden, weil dort
   * inzwischen auch die Unterordner anderer Logins liegen können.
   */
  deleteLogin(id: string): void {
    const all = this.listLogins();
    const login = all.find((entry) => entry.id === id);
    if (!login) return;
    const remaining = all.filter((entry) => entry.id !== id);

    // Wenn der Standard-Login entfernt wird, ältesten verbleibenden Login
    // zum neuen Standard befördern — so bleibt der Default eindeutig.
    if (login.isDefault) {
      const candidates = remaining
        .filter((entry) => entry.siteId === login.siteId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (candidates[0]) candidates[0].isDefault = true;
    }

    this.writeJson(this.loginsFile, remaining);

    try {
      const profile = this.loginProfileDir(login);
      const siteRoot = path.resolve(this.profileDir(login.siteId));
      if (!fs.existsSync(profile)) return;
      if (path.resolve(profile) !== siteRoot) {
        fs.rmSync(profile, { recursive: true, force: true });
        return;
      }

      // Alt-Profil liegt direkt im Site-Wurzelordner: alle eigenen Dateien
      // entfernen, aber Unterordner verbleibender verschachtelter Logins behalten.
      const preserve = new Set(
        remaining
          .filter((entry) => entry.siteId === login.siteId)
          .map((entry) => {
            try {
              return path.basename(this.loginProfileDir(entry));
            } catch {
              return '';
            }
          }),
      );
      for (const entry of fs.readdirSync(siteRoot)) {
        if (preserve.has(entry)) continue;
        fs.rmSync(path.join(siteRoot, entry), { recursive: true, force: true });
      }
    } catch (err) {
      console.error('Login-Profil konnte nicht vollständig gelöscht werden:', err);
    }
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

  // ---- Eigene Sprachpakete -----------------------------------------------
  /** Sprachcodes werden zugleich Dateinamen — deshalb streng und traversal-sicher validieren. */
  private assertValidLanguageCode(code: string): string {
    const normalized = code.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized) || normalized.length > 64) {
      throw new Error('Ungültiger Sprachcode');
    }
    return normalized;
  }

  private normalizeLanguagePackage(input: CustomLanguagePackage): CustomLanguagePackage {
    if (!input || typeof input !== 'object') throw new Error('Ungültiges Sprachpaket');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 100) throw new Error('Ungültiger Sprachname');
    const code = this.assertValidLanguageCode(typeof input.code === 'string' ? input.code : '');
    if (BUILT_IN_LANGUAGE_CODES.some((builtIn) => builtIn.toLowerCase() === code)) {
      throw new Error('Eingebaute Sprachcodes können nicht überschrieben werden');
    }
    if (!input.keys || typeof input.keys !== 'object' || Array.isArray(input.keys)) {
      throw new Error('Ungültige Übersetzungsliste');
    }
    const keys: Record<string, string> = {};
    for (const [key, value] of Object.entries(input.keys)) {
      if (typeof key !== 'string' || key.length > 160 || typeof value !== 'string') {
        throw new Error('Ungültige Übersetzungsliste');
      }
      keys[key] = value;
    }
    return { name, code, keys };
  }

  private languageFile(code: string): string {
    return path.join(this.languagesDir, `${this.assertValidLanguageCode(code)}.json`);
  }

  listCustomLanguages(): CustomLanguagePackage[] {
    if (!fs.existsSync(this.languagesDir)) return [];
    const result: CustomLanguagePackage[] = [];
    for (const file of fs.readdirSync(this.languagesDir)) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(this.languagesDir, file);
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as CustomLanguagePackage;
        const normalized = this.normalizeLanguagePackage(parsed);
        // Dateiname und Code müssen zusammenpassen, damit Löschen/Überschreiben eindeutig bleibt.
        if (path.basename(file, '.json') !== normalized.code) {
          console.error('Sprachpaket ignoriert (Dateiname/Code passen nicht zusammen):', file);
          continue;
        }
        result.push(normalized);
      } catch (err) {
        console.error('Sprachpaket konnte nicht gelesen werden:', file, err);
      }
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, 'de') || a.code.localeCompare(b.code));
  }

  saveCustomLanguage(language: CustomLanguagePackage): CustomLanguagePackage {
    const normalized = this.normalizeLanguagePackage(language);
    this.writeJson(this.languageFile(normalized.code), normalized);
    return normalized;
  }

  deleteCustomLanguage(code: string): void {
    const file = this.languageFile(code);
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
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
