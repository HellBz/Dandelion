/**
 * Dandelion – zentrales Datenmodell.
 *
 * Konzepte:
 *  - Site:      Eine Webseite mit Login-URL und Browser-Profil (Session).
 *  - Flow:      Eine geordnete Schrittfolge auf einer Site (z. B. "Modell hochladen").
 *  - Dataset:   Ein wiederverwendbarer Datensatz (Titel, Beschreibung, Tags, Bilder, Dateien).
 *  - PublishRun: Ein tatsächlicher Durchlauf: Dataset x Flow auf einer Site, mit Ergebnis.
 */

// ---------------------------------------------------------------------------
// Eingebaute Oberflächensprachen. Die Liste liegt im Shared-Bereich, damit
// Renderer-Validierung und Main-Persistenz denselben Kollisions-Schutz nutzen.
// ---------------------------------------------------------------------------

export const BUILT_IN_LANGUAGE_CODES = [
  'de',
  'en',
  'es',
  'fr',
  'it',
  'pt',
  'nl',
  'pl',
  'cs',
  'sk',
  'tr',
  'ru',
  'uk',
  'zh-CN',
  'ja',
  'ko',
  'sv',
  'da',
  'fi',
  'el',
] as const;

// ---------------------------------------------------------------------------
// Element-Fingerabdruck: mehrere redundante Strategien, um ein Element
// zuverlässig wiederzufinden, auch wenn sich die Seite leicht ändert.
// ---------------------------------------------------------------------------

export type StrategyKind =
  | 'testId'      // data-testid / data-test / data-cy
  | 'id'          // stabile HTML-ID
  | 'name'        // name-Attribut
  | 'placeholder' // placeholder-Text (Inputs)
  | 'label'       // verknüpftes <label>- oder aria-label-Text
  | 'cssClasses'  // tag + stabile Klassen (sprachunabhängig, ohne Positionen)
  | 'text'        // sichtbarer Text (Buttons, Links)
  | 'role'        // ARIA-Rolle + Name
  | 'css'         // struktureller CSS-Pfad
  | 'xpath'       // XPath
  | 'coords';     // letzter Ausweg: Koordinaten relativ zum Viewport

export interface ElementStrategy {
  kind: StrategyKind;
  value: string;
  /** Höher = wird zuerst versucht. 0-100 */
  score: number;
}

export interface ElementRef {
  strategies: ElementStrategy[];
  /** Validierungshints: Tag-Name und Textausschnitt, wie beim Aufnehmen gesehen */
  tagName?: string;
  textSnippet?: string;
  /** menschenlesbare Beschreibung, z. B. 'Button "Create Model"' */
  label?: string;
  /** Bei Elementen in iframes: Index/URL-Kette vom Hauptframe zum Zielframe */
  frameChain?: { index: number; url: string }[];
}

// ---------------------------------------------------------------------------
// Wertquellen: woher kommt der Inhalt für einen Schritt?
// ---------------------------------------------------------------------------

export type DatasetFieldKey =
  | 'title'
  | 'description'
  | 'shortDescription'
  | 'tags'
  | string; // auch Custom-Felder via `custom:<name>`

export interface ValueTransform {
  /** Bei Tags: '#' voranstellen */
  hashtagPrefix?: boolean;
  /** Wie Tags eingefügt werden: kommagetrennt in ein Feld oder einzeln mit Enter */
  tagMode?: 'comma' | 'enter' | 'space';
  /** Text kürzen auf N Zeichen */
  maxLength?: number;
  /** Zeilenumbrüche durch Leerzeichen ersetzen */
  singleLine?: boolean;
}

export type ValueSource =
  | { kind: 'datasetField'; field: DatasetFieldKey; transform?: ValueTransform }
  | { kind: 'fixed'; value: string }
  | { kind: 'prompt'; promptLabel: string };

/** Dateiart eines Eintrags — wird u. a. für gezielte Upload-Slots benutzt */
export type DatasetFileKind = 'image' | 'model' | 'gcode' | 'other';

export type ImageRole = 'coverWide' | 'coverTall' | 'gallery' | 'print';

export type FileSource =
  | { kind: 'datasetImages' }
  | { kind: 'datasetFiles' }
  | { kind: 'datasetKind'; fileKind: DatasetFileKind }
  | { kind: 'datasetImageRole'; role: ImageRole }
  | { kind: 'fixedFiles'; paths: string[] };

// ---------------------------------------------------------------------------
// Flow-Schritte
// ---------------------------------------------------------------------------

interface StepBase {
  id: string;
  /** Optionale Notiz, was dieser Schritt tut */
  note?: string;
  /** Schritt deaktivieren ohne zu löschen */
  disabled?: boolean;
  /** Bei Fehler trotzdem weiter? (Standard: nein) */
  optional?: boolean;
}

// ---------------------------------------------------------------------------
// apiRequest-Schritte: HTTP-Aufrufe direkt aus dem Ablauf — ohne Browser,
// mit Platzhaltern für Profil-Daten (Cookies/localStorage), Eintragsfelder,
// früher extrahierte Werte, Geheimnisse und generierte Zeit-/Zufallswerte.
//
// Platzhalter-Syntax {{...}} in url/headers/bodyTemplate/expect.equals:
//   {{cookie.NAME}}       Cookie-Wert aus dem Browser-Profil des Logins
//   {{localStorage.KEY}}  LocalStorage-Wert aus dem Browser-Profil
//   {{env.NAME}}          Geheimnis aus der zentralen Secrets-Verwaltung
//   {{field.titel}}       Eintragsfeld wie bei type-Schritten
//   {{var.key}}           zuvor per extract gelegter Wert
//   {{uuid}}              zufällige UUID pro Vorkommen
//   {{unixtime}}          aktuelle Unix-Zeit in Sekunden
//   {{unixtimeMinus90d}}  unixtime minus 90 Tage
//   {{unixtimeTodayUtc}}  unixtime der heutigen UTC-Mitternacht
// ---------------------------------------------------------------------------

export interface ApiRequestExtract {
  /** Name, unter dem der Wert im Lauf-Kontext abgelegt wird ({{var.key}}) */
  key: string;
  /** Einfache Dot-Notation in der JSON-Antwort, z. B. result.continueDays */
  jsonPath: string;
}

export interface ApiRequestExpect {
  /** Einfache Dot-Notation in der JSON-Antwort */
  jsonPath: string;
  /** Erwarteter Wert als Text; Platzhalter werden interpoliert. Fehlt equals, genügt ein truthy Wert. */
  equals?: string;
}

export type Step =
  | (StepBase & { type: 'navigate'; url: string })
  | (StepBase & { type: 'click'; target: ElementRef; isSubmit?: boolean })
  | (StepBase & { type: 'type'; target: ElementRef; source: ValueSource; clearFirst?: boolean })
  | (StepBase & { type: 'press'; key: string; target?: ElementRef })
  | (StepBase & { type: 'upload'; target: ElementRef; source: FileSource; slotName?: string })
  | (StepBase & { type: 'select'; target: ElementRef; source: ValueSource })
  | (StepBase & { type: 'check'; target: ElementRef; checked: boolean })
  | (StepBase & { type: 'waitFor'; target: ElementRef; timeoutMs?: number })
  | (StepBase & { type: 'wait'; ms: number })
  | (StepBase & { type: 'captureUrl'; resultKey: string })
  | (StepBase & { type: 'extractText'; target: ElementRef; resultKey: string })
  | (StepBase & { type: 'assertText'; target: ElementRef; source: ValueSource })
  | (StepBase & { type: 'expectNavigation'; timeoutMs?: number })
  | (StepBase & {
      type: 'apiRequest';
      method: 'GET' | 'POST';
      url: string;
      headers?: Record<string, string>;
      /** JSON-/Text-Vorlage mit {{…}}-Platzhaltern (nur für POST) */
      bodyTemplate?: string;
      extract?: ApiRequestExtract[];
      expect?: ApiRequestExpect;
    });

export type StepType = Step['type'];

// ---------------------------------------------------------------------------
// Flow + Site
// ---------------------------------------------------------------------------

export interface Flow {
  id: string;
  name: string;
  description?: string;
  /** Start-URL des Flows (z. B. Upload-Seite) */
  startUrl: string;
  steps: Step[];
  /** Soll der letzte Submit-Schritt automatisch ausgeführt werden? */
  autoSubmit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  name: string;
  baseUrl: string;
  loginUrl: string;
  /** Ordnername des Browser-Profils (Sessions) – abgeleitet aus id */
  createdAt: string;
  flows: Flow[];
  /** Freie Notizen des Nutzers */
  notes?: string;
}

/**
 * Benannter Login/Account einer Seite. Jeder Login besitzt ein eigenes
 * persistentes Chrome-Profil. `profilePath` ist optional und relativ zum
 * userData/profiles-Verzeichnis; fehlt er, gilt `<siteId>/<loginId>`.
 * Der migrierte Standard-Login alter Installationen zeigt explizit auf das
 * frühere flache Profil `<siteId>`, damit bestehende Sessions erhalten bleiben.
 */
export interface SiteLogin {
  id: string;
  siteId: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string;
  /** Relativ zu userData/profiles — nur für Sonderfälle wie die Alt-Migration gesetzt */
  profilePath?: string;
  /** Bevorzugter Login, wenn kein Login explizit gewählt wurde */
  isDefault?: boolean;
}

// ---------------------------------------------------------------------------
// Dataset
// ---------------------------------------------------------------------------

export interface DatasetFile {
  /** Dateiname innerhalb des Dataset-Ordners */
  file: string;
  /** Originalname beim Import */
  originalName: string;
  kind: DatasetFileKind;
  caption?: string;
}

export interface Dataset {
  id: string;
  /** Zugehöriges Formular (Vorlage). Alt-Datensätze ohne formId gelten als dem Standard-Formular zugehörig. */
  formId?: string;
  title: string;
  description: string;
  shortDescription?: string;
  tags: string[];
  files: DatasetFile[];
  customFields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Formular-Vorlagen: Der Nutzer baut zusammen, welche Felder ein Formular
// hat. Beim Veröffentlichen wird anhand dieser Felder die Dateneingabe
// gerendert. Die Feld-Schlüssel nutzen dasselbe Vokabular wie die
// Flow-Wertquellen (datasetField), deshalb funktioniert die Engine unverändert.
// ---------------------------------------------------------------------------

export type FormFieldKind = 'text' | 'longtext' | 'tags' | 'images' | 'files';

export interface FormFieldDef {
  /**
   * Feld-Schlüssel. Standardfelder: 'title', 'shortDescription', 'description',
   * 'tags', 'images', 'files'. Eigene Felder: 'custom:<name>'.
   */
  key: string;
  kind: FormFieldKind;
  /** Anzeigename im Eingabeformular, z. B. 'Modellname' */
  label: string;
  required?: boolean;
  /** Hilfetext/Platzhalter */
  hint?: string;
}

export interface FormTemplate {
  id: string;
  name: string;
  description?: string;
  fields: FormFieldDef[];
  createdAt: string;
  updatedAt: string;
}

/** Die Standard-Feldpalette, aus der Formulare zusammengebaut werden */
export const STANDARD_FORM_FIELDS: Omit<FormFieldDef, 'required' | 'hint'>[] = [
  { key: 'title', kind: 'text', label: 'Titel' },
  { key: 'shortDescription', kind: 'text', label: 'Kurzbeschreibung' },
  { key: 'description', kind: 'longtext', label: 'Beschreibung' },
  { key: 'tags', kind: 'tags', label: 'Tags' },
  { key: 'images', kind: 'images', label: 'Bilder' },
  { key: 'files', kind: 'files', label: 'Dateien (STL, 3MF, G-Code)' },
];

// ---------------------------------------------------------------------------
// Publish-Läufe + Historie
// ---------------------------------------------------------------------------

export type RunStatus =
  | 'pending'
  | 'running'
  | 'waiting_user'   // z. B. manueller Submit oder Captcha nötig
  | 'success'
  | 'error'
  | 'aborted';

export interface StepLogEntry {
  stepId: string;
  stepIndex: number;
  stepType: StepType;
  status: 'ok' | 'error' | 'skipped';
  message?: string;
  at: string;
  durationMs?: number;
}

export interface PublishRun {
  id: string;
  /** Fehlt bei bewusst eintragslosen Läufen (reine Klick-/Check-in-Abläufe) */
  datasetId?: string;
  /** Fehlt bei bewusst eintragslosen Läufen */
  datasetTitle?: string;
  siteId: string;
  siteName: string;
  flowId: string;
  flowName: string;
  /** Login, mit dem dieser Lauf ausgeführt wurde (bei Alt-Läufen nicht vorhanden) */
  loginId?: string;
  loginName?: string;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  /** Erkannte Ergebnis-URLs, z. B. { resultUrl: 'https://…/model/123' } */
  captured: Record<string, string>;
  /** Finale URL am Ende eines erfolgreichen Laufs (z. B. Detailseite nach dem Absenden) */
  resultUrl?: string;
  errorStepIndex?: number;
  errorMessage?: string;
  log: StepLogEntry[];
}

/** Optionen eines Veröffentlichungs-/Ausführungslaufs */
export interface RunFlowOptions {
  autoSubmit?: boolean;
  keepOpen?: boolean;
  loginId?: string;
  /** Maximale Wartezeit auf Input-/Confirm-Interaktionen (Standard im Main-Prozess) */
  interactionTimeoutMs?: number;
  /**
   * Pro-Lauf-Überschreibung der globalen Headless-Einstellung:
   * true = Browser unsichtbar, false = sichtbar, undefined = globale Einstellung.
   * Scheduler-Läufe setzen das Feld bewusst nicht — sie folgen der Einstellung.
   */
  headlessOverride?: boolean;
  /**
   * true = manueller Testlauf aus dem Ablauf-Editor. Testläufe lösen keine
   * Push-Benachrichtigungen aus — benachrichtigt wird nur bei echten
   * Veröffentlichungs-, Zeitplan- und API-Läufen.
   */
  isTestRun?: boolean;
}

// ---------------------------------------------------------------------------
// Einstellungen: lokale API, MCP-Server und Browser-Ausführung.
// Werden als settings.json im userData/data-Verzeichnis gespeichert.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Push-Benachrichtigungen bei Lauf-Ereignissen über externe Dienste.
// Alle drei Dienste sind unabhängig voneinander aktivierbar; aktivierte
// Dienste werden parallel benachrichtigt. Zugangsdaten bleiben ausschließlich
// lokal in settings.json gespeichert.
// ---------------------------------------------------------------------------

export interface TelegramNotificationSettings {
  enabled: boolean;
  /** Bot-Token von @BotFather, z. B. „123456:ABC-DEF…“ */
  botToken: string;
  /** Ziel-Chat: numerische ID oder @kanalname */
  chatId: string;
}

export interface NtfyNotificationSettings {
  enabled: boolean;
  /** Server-Basis-URL ohne Pfad (Standard: https://ntfy.sh) */
  server: string;
  /** Frei erfundener Topic-Name, in der ntfy-App abonniert */
  topic: string;
  /** Optional: Zugangstoken für geschützte Server/Topics */
  token?: string;
}

export interface DiscordNotificationSettings {
  enabled: boolean;
  /** Vollständige Webhook-URL des Kanals */
  webhookUrl: string;
}

/**
 * Benutzerdefinierter HTTP-Aufruf als vierter Benachrichtigungs-Kanal:
 * URL, Header und Body sind frei wählbar und dürfen Platzhalter enthalten.
 *
 * Platzhalter-Syntax {{...}} in url/headers/bodyTemplate:
 *   {{run.site}}          Seitenname des Laufs
 *   {{run.flow}}          Ablaufname
 *   {{run.login}}         Login-Name (leer, wenn unbekannt)
 *   {{run.status}}        'success' oder 'error'
 *   {{run.error}}         Fehlertext (leer bei Erfolg)
 *   {{run.duration}}      Lauf-Dauer in Sekunden
 *   {{run.triggeredBy}}   Auslöser, z. B. „Zeitplan" (leer, wenn unbekannt)
 *   {{cookie.NAME}}       Cookie aus dem Browser-Profil des gewählten Logins
 *   {{localStorage.KEY}}  localStorage-Wert aus dem Browser-Profil
 *   {{env.NAME}}          Geheimnis aus der zentralen Secrets-Verwaltung
 *   {{uuid}}              zufällige UUID pro Vorkommen
 *   {{unixtime}}          aktuelle Unix-Zeit in Sekunden
 *
 * cookie./localStorage.-Platzhalter beziehen sich auf das Profil des unter
 * loginSiteId/loginId gewählten Logins. Ohne Wahl bleiben sie ungelöst
 * stehen und eine Warnung landet im Log — der Versand selbst läuft weiter.
 */
export interface CustomNotificationSettings {
  enabled: boolean;
  /** Ziel-URL, Platzhalter erlaubt */
  url: string;
  /** HTTP-Methode (Standard: POST) */
  method: 'POST' | 'PUT';
  /** Zusätzliche Header; Werte dürfen Platzhalter enthalten */
  headers?: Record<string, string>;
  /** Text-/JSON-Vorlage mit Platzhaltern. Leer = Standard-Nachricht als JSON. */
  bodyTemplate?: string;
  /** Seite, aus deren Browser-Profil cookie/localStorage-Platzhalter kommen */
  loginSiteId?: string;
  /** Login innerhalb der Seite; fehlt er, gilt der Standard-Login der Seite */
  loginId?: string;
}

export interface NotificationSettings {
  /** Bei fehlgeschlagenen Läufen benachrichtigen (Standard: an) */
  onFailure: boolean;
  /** Bei erfolgreichen Läufen benachrichtigen (Standard: aus) */
  onSuccess: boolean;
  telegram: TelegramNotificationSettings;
  ntfy: NtfyNotificationSettings;
  discord: DiscordNotificationSettings;
  custom: CustomNotificationSettings;
}

/** Dienste, für die Test-Benachrichtigungen verschickt werden können */
export type NotificationServiceKind = 'telegram' | 'ntfy' | 'discord' | 'custom';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  onFailure: true,
  onSuccess: false,
  telegram: { enabled: false, botToken: '', chatId: '' },
  ntfy: { enabled: false, server: 'https://ntfy.sh', topic: '' },
  discord: { enabled: false, webhookUrl: '' },
  custom: { enabled: false, url: '', method: 'POST' },
};

export interface AppSettings {
  /** Lokale HTTP-API aktivieren (nur localhost, x-api-key Auth) */
  apiEnabled: boolean;
  /** API-Schlüssel — wird beim ersten Aktivieren automatisch generiert (UUID) */
  apiKey: string;
  /** Port der lokalen HTTP-API (Standard: 4173) */
  apiPort: number;
  /** MCP-Server aktivieren (JSON-RPC 2.0 über HTTP POST /mcp) */
  mcpEnabled: boolean;
  /** Port des MCP-Servers (Standard: 4174) */
  mcpPort: number;
  /** Browser für Veröffentlichungs-Läufe unsichtbar (headless) starten */
  headless: boolean;
  /** Beim Schließen des Fensters im System-Tray weiterlaufen statt zu beenden */
  closeToTray: boolean;
  /** Push-Benachrichtigungen bei Lauf-Ereignissen */
  notifications: NotificationSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiEnabled: false,
  apiKey: '',
  apiPort: 4173,
  mcpEnabled: false,
  mcpPort: 4174,
  headless: false,
  closeToTray: true,
  notifications: DEFAULT_NOTIFICATION_SETTINGS,
};

/** Laufzeit-Status eines der beiden lokalen Server */
export interface ServerEndpointStatus {
  running: boolean;
  port: number;
  /** z. B. „Port bereits belegt" */
  error?: string;
}

export interface ServerStatus {
  api: ServerEndpointStatus;
  mcp: ServerEndpointStatus;
}

// ---------------------------------------------------------------------------
// Windows-Autostart. Der tatsächliche Zustand wird bewusst aus dem
// Betriebssystem gelesen und nicht als eigene Einstellung gespiegelt.
// ---------------------------------------------------------------------------

export interface AutostartStatus {
  /** Unter Windows und Linux verfügbar; auf anderen Plattformen/in Tests ohne passende Umgebung false */
  available: boolean;
  openAtLogin: boolean;
  /** Fehlertext, falls das Betriebssystem den Status nicht liefern/setzen konnte */
  error?: string;
  /**
   * Plattform, auf der der Status ermittelt wurde. Die Oberfläche wählt damit
   * die passende Textvariante (Windows-Login-Item vs. XDG-Autostart).
   */
  platform?: NodeJS.Platform;
}

// ---------------------------------------------------------------------------
// Zeitplan-Jobs. Ein Job wählt genau einen Ablauf und entweder einen
// bestimmten Login oder alle Logins der Seite. datasetId ist bewusst optional,
// damit reine Check-in-/Klickabläufe ohne Eintragsdaten ausgeführt werden
// können. `schedule` ist im Input aus Migrationsgründen optional; gespeicherte
// Jobs werden beim Laden immer auf ein vollständiges schedule-Objekt
// normalisiert (Alt-Jobs ohne Feld gelten als type: 'startup').
// ---------------------------------------------------------------------------

export type SchedulerScheduleType = 'startup' | 'daily' | 'weekly' | 'interval';

export interface SchedulerSchedule {
  type: SchedulerScheduleType;
  /** Lokale Uhrzeit im Format HH:MM — für daily/weekly */
  time?: string;
  /** JS-Wochentage: 0 = Sonntag … 6 = Samstag — für weekly */
  weekdays?: number[];
  /** positive Minutenzahl — für interval */
  intervalMinutes?: number;
}

export interface SchedulerJobInput {
  siteId: string;
  flowId: string;
  /** Ausführung mit genau diesem Login — alternativ allLogins: true */
  loginId?: string;
  /** true = nacheinander mit allen Logins der Seite ausführen */
  allLogins?: boolean;
  /** Optional: Eintrag für Abläufe, die Formularfelder oder Uploads nutzen */
  datasetId?: string;
  /** Fehlt in Alt-Clients/Alt-Daten: dann wie bisher „beim Programmstart“ */
  schedule?: SchedulerSchedule;
  enabled: boolean;
}

export interface SchedulerJob extends SchedulerJobInput {
  id: string;
  /** In gespeicherten Jobs immer vorhanden (fehlende Alt-Felder => startup) */
  schedule: SchedulerSchedule;
  /** Zeitpunkt der letzten Auslösung durch die Timer-Engine (ISO-String) */
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Benutzerdefinierte Sprachpakete. Renderer validiert die Übersetzungs-Keys
// gegen den deutschen Master; Main persistiert sie als einzelne JSON-Dateien.
// ---------------------------------------------------------------------------

export interface CustomLanguagePackage {
  /** Anzeigename im Sprachumschalter, z. B. „Mein Deutsch“ */
  name: string;
  /** Stabiler, dateisystem-sicherer Sprachcode, z. B. „de-custom“ */
  code: string;
  /** Flache Übersetzungsliste wie in den eingebauten Sprachdateien */
  keys: Record<string, string>;
}

export interface LanguageExportRequest {
  suggestedFileName: string;
  /** Vollständig serialisiertes Sprachpaket (JSON-Text) */
  content: string;
  /** Bereits lokalisierter Titel des nativen Speicherdialogs */
  title?: string;
}

export interface LanguageExportResult {
  canceled: boolean;
  filePath?: string;
}

export interface LanguagePackageFileResult {
  canceled: boolean;
  filePath?: string;
  content?: string;
}

// ---------------------------------------------------------------------------
// Export/Import von „Creations" (Seiten mit Abläufen, Formularvorlagen)
// als portable JSON-Dateien zum Teilen.
//
// Sicherheitsgrundsatz: NIEMALS Logins, Cookies, Browser-Profile, Einträge
// (Datasets) oder Verlauf exportieren. Der Export enthält ausschließlich die
// öffentlich teilbare Beschreibung: Seiten-URLs, Ablauf-Schritte, Formularfelder.
// IDs bleiben im Export erhalten (intern konsistent); beim Import werden alle
// IDs neu generiert, damit keine Kollisionen mit Bestandsdaten entstehen.
// ---------------------------------------------------------------------------

export const CREATION_EXPORT_FORMAT = 'dandelion-export';
/**
 * Vor dem Rebranding erzeugte Dateien bleibt der Import bewusst kompatibel.
 * Neue Exporte verwenden ausschließlich CREATION_EXPORT_FORMAT.
 */
export const LEGACY_CREATION_EXPORT_FORMATS = ['multipublish-export'] as const;
export const CREATION_EXPORT_VERSION = 1;
/** Empfohlene Dateiendung inklusive Punkt, z. B. `meine-seite.dandelion.json` */
export const CREATION_EXPORT_EXTENSION = '.dandelion.json';
export type CreationExportFormat = typeof CREATION_EXPORT_FORMAT | (typeof LEGACY_CREATION_EXPORT_FORMATS)[number];

export interface CreationExportFile {
  format: CreationExportFormat;
  version: typeof CREATION_EXPORT_VERSION;
  /** ISO-Zeitpunkt des Exports */
  exportedAt: string;
  kind: 'site' | 'form';
  /** Anzeigename des exportierten Objekts (Kopie von site.name / form.name) */
  name: string;
  /**
   * Sicherheitshinweise aus der Export-Prüfung (z. B. feste Werte, die nach
   * Passwort/Token aussehen). Reine Hinweise — der Export wird nie blockiert.
   */
  warnings?: string[];
  /** Vollständige Seite inkl. aller Abläufe/Schritte (nur bei kind 'site') */
  site?: Site;
  /** Vollständige Formularvorlage (nur bei kind 'form') */
  form?: FormTemplate;
}

/** Ergebnis eines erfolgreichen Exports (null im API-Vertrag = Nutzer hat abgebrochen) */
export interface CreationExportResult {
  filePath: string;
  /** Sicherheitshinweise, die beim Export erkannt wurden (leer = alles sauber) */
  warnings: string[];
}

/** Ergebnis eines erfolgreichen Imports (null im API-Vertrag = Nutzer hat abgebrochen) */
export interface CreationImportResult {
  kind: 'site' | 'form';
  /** Endgültiger Name nach dem Import (bei Konflikten mit „ (importiert)"-Suffix) */
  name: string;
  /** Neu vergebene ID des importierten Objekts — für die Navigation in der Oberfläche */
  id: string;
  /** Hinweise aus der erneuten Prüfung des importierten Inhalts */
  warnings: string[];
}

// ---------------------------------------------------------------------------
// IPC-API-Vertrag (Preload <-> Main). Dieselbe API wird später auch
// über MCP exponiert – deshalb bewusst prozess-/framework-neutral gehalten.
// ---------------------------------------------------------------------------

export interface SiteSessionStatus {
  siteId: string;
  /** Geprüfter Login (ohne explizite Auswahl: Standard-Login) */
  loginId?: string;
  loginName?: string;
  browserOpen: boolean;
  /** Alle gerade geöffneten Login-Kontexte dieser Seite */
  openLoginIds?: string[];
  loggedIn: 'unknown' | 'yes' | 'no';
  checking: boolean;
}

// ---------------------------------------------------------------------------
// Session-Daten eines Logins: Cookies + localStorage aus dem Browser-Profil.
// Sensibel — das sind die Schlüssel zum Account. Die Oberfläche zeigt Werte
// maskiert; die lokale REST-API gibt sie nur mit ?includeValues=1 preis.
// ---------------------------------------------------------------------------

export interface SessionCookieInfo {
  name: string;
  value: string;
  domain: string;
  /** Unix-Sekunden; -1 = Session-Cookie */
  expires: number;
}

export interface SessionStorageEntry {
  key: string;
  value: string;
}

export interface LoginSessionData {
  loginId: string;
  loginName: string;
  cookies: SessionCookieInfo[];
  localStorage: SessionStorageEntry[];
  /** ISO-Zeitpunkt des Auslesens */
  readAt: string;
}

// ---------------------------------------------------------------------------
// Platzhalter-Vorschau für den custom-Benachrichtigungskanal: NUR Schlüssel
// und maskierte Kurzwerte — die IPC-Schnittstelle gibt hier grundsätzlich
// keine vollständigen Werte heraus.
// ---------------------------------------------------------------------------

export interface SessionKeyPreviewEntry {
  /** Schlüsselname, wie er im Platzhalter verwendet wird, z. B. „session_token“ */
  key: string;
  /** Maskierter Kurzwert (erste 4 + … + letzte 2 Zeichen; kurze Werte nur •••) */
  maskedValue: string;
}

export interface SessionKeysPreview {
  loginId: string;
  loginName: string;
  cookies: SessionKeyPreviewEntry[];
  localStorage: SessionKeyPreviewEntry[];
  /** ISO-Zeitpunkt des Auslesens */
  readAt: string;
}

// ---------------------------------------------------------------------------
// Zentrale Secrets-Verwaltung: benannte Geheimnisse, verschlüsselt in
// secrets.json (Electron safeStorage/DPAPI in der echten App). Nutzbar als
// {{env.NAME}}-Platzhalter überall, wo Platzhalter aufgelöst werden.
// Die IPC-Schnittstelle ist write-only wie bei GitHub Secrets: Werte
// verlassen den Main-Prozess niemals in Richtung Oberfläche.
// ---------------------------------------------------------------------------

export interface SecretMeta {
  /** Normalisierter Name: A-Z0-9_ (uppercase) */
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecorderEvent {
  kind: 'click' | 'type' | 'press' | 'upload' | 'navigate' | 'select' | 'check';
  target?: ElementRef;
  value?: string;
  key?: string;
  url?: string;
  at: string;
}

export interface MultiFileApi {
  // Sites
  listSites(): Promise<Site[]>;
  createSite(input: { name: string; baseUrl: string; loginUrl: string }): Promise<Site>;
  updateSite(site: Site): Promise<Site>;
  deleteSite(siteId: string): Promise<void>;

  // Flows
  saveFlow(siteId: string, flow: Flow): Promise<Site>;
  deleteFlow(siteId: string, flowId: string): Promise<Site>;

  // Formulare (Vorlagen)
  listForms(): Promise<FormTemplate[]>;
  createForm(input: { name: string; description?: string; fields: FormFieldDef[] }): Promise<FormTemplate>;
  updateForm(form: FormTemplate): Promise<FormTemplate>;
  deleteForm(formId: string): Promise<void>;

  // Datasets (gespeicherte Formular-Einträge)
  listDatasets(): Promise<Dataset[]>;
  createDataset(input: Partial<Dataset>): Promise<Dataset>;
  updateDataset(dataset: Dataset): Promise<Dataset>;
  deleteDataset(datasetId: string): Promise<void>;
  importFiles(datasetId: string, kind: DatasetFile['kind']): Promise<Dataset>;
  /** Bilddatei eines Eintrags als data-URL fuer Vorschau-Thumbnails */
  getFileDataUrl(datasetId: string, file: string): Promise<string>;
  removeFile(datasetId: string, file: string): Promise<Dataset>;
  openDatasetFolder(datasetId: string): Promise<void>;

  // Logins (mehrere benannte Accounts pro Seite)
  listLogins(siteId?: string): Promise<SiteLogin[]>;
  createLogin(siteId: string, input: { name: string }): Promise<SiteLogin>;
  renameLogin(loginId: string, name: string): Promise<SiteLogin>;
  deleteLogin(loginId: string): Promise<void>;

  // Browser / Sessions
  openLogin(siteId: string, loginId?: string): Promise<void>;
  closeBrowser(siteId: string, loginId?: string): Promise<void>;
  sessionStatus(siteId: string, loginId?: string): Promise<SiteSessionStatus>;
  /**
   * Liest Cookies + localStorage aus dem Browser-Profil eines Logins.
   * Startet dafür bei Bedarf einen unsichtbaren Browser auf dem Profil.
   * Sensible Account-Schlüssel — die Oberfläche zeigt Werte maskiert an.
   */
  readSessionData(siteId: string, loginId?: string): Promise<LoginSessionData>;
  /**
   * Schlüssel-Vorschau für die Platzhalter-Auswahl des custom-Benachrichtigungs-
   * kanals: liefert NUR die Schlüsselnamen plus maskierte Kurzwerte
   * (erste 4 + … + letzte 2 Zeichen) — niemals vollständige Werte.
   */
  previewSessionKeys(siteId: string, loginId?: string): Promise<SessionKeysPreview>;

  // Recorder
  startRecording(siteId: string, startUrl: string, loginId?: string): Promise<void>;
  stopRecording(siteId: string, loginId?: string): Promise<RecorderEvent[]>;

  // Element-Picker: öffnet Browser, Nutzer klickt ein Element, Ref kommt zurück
  pickElement(siteId: string, url: string, loginId?: string): Promise<ElementRef | null>;

  // Ausführen — datasetId darf null/undefined sein für reine Abläufe ohne Eintragsdaten
  runFlow(datasetId: string | null | undefined, siteId: string, flowId: string, opts?: RunFlowOptions): Promise<PublishRun>;
  abortRun(runId: string): Promise<void>;

  // Historie
  listRuns(): Promise<PublishRun[]>;
  deleteRun(runId: string): Promise<void>;

  // Einstellungen (lokale API / MCP / Headless)
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  regenerateApiKey(): Promise<AppSettings>;
  getServerStatus(): Promise<ServerStatus>;
  /**
   * Schickt eine Test-Benachrichtigung über den gewählten Dienst mit den
   * aktuell gespeicherten Zugangsdaten. Wirft einen Fehler, wenn der Versand
   * nicht klappt — die Oberfläche zeigt die Ursache direkt am Knopf an.
   */
  sendTestNotification(service: NotificationServiceKind): Promise<void>;

  // Geheimnisse (zentrale Secrets-Verwaltung für {{env.NAME}}-Platzhalter).
  // listSecrets liefert NIEMALS Werte — nur Namen und Zeitstempel.
  // setSecret/deleteSecret liefern die aktualisierte Liste direkt mit.
  listSecrets(): Promise<SecretMeta[]>;
  /** Legt ein Geheimnis an oder ersetzt seinen Wert; Name wird uppercase normalisiert */
  setSecret(name: string, value: string): Promise<SecretMeta[]>;
  deleteSecret(name: string): Promise<SecretMeta[]>;

  // Windows-Autostart (Ist-Status kommt direkt vom Betriebssystem)
  getAutostartStatus(): Promise<AutostartStatus>;
  setAutostartEnabled(enabled: boolean): Promise<AutostartStatus>;

  // Zeitplan-Jobs für den App-Start
  listSchedulerJobs(): Promise<SchedulerJob[]>;
  createSchedulerJob(input: SchedulerJobInput): Promise<SchedulerJob>;
  updateSchedulerJob(job: SchedulerJob): Promise<SchedulerJob>;
  deleteSchedulerJob(jobId: string): Promise<void>;
  runSchedulerJobNow(jobId: string): Promise<void>;

  // Eigene Sprachpakete (Export/Import mit nativem Dateidialog)
  listCustomLanguages(): Promise<CustomLanguagePackage[]>;
  saveCustomLanguage(language: CustomLanguagePackage): Promise<CustomLanguagePackage>;
  deleteCustomLanguage(code: string): Promise<void>;
  exportLanguagePackage(input: LanguageExportRequest): Promise<LanguageExportResult>;
  pickLanguagePackageFile(title?: string): Promise<LanguagePackageFileResult>;

  // Creations teilen: Seiten/Formulare als portable Datei exportieren/importieren.
  // Export enthält niemals Logins, Cookies, Profile, Einträge oder Verlauf.
  // Beide geben null zurück, wenn der Nutzer den Dateidialog abbricht.
  exportSite(siteId: string): Promise<CreationExportResult | null>;
  exportForm(formId: string): Promise<CreationExportResult | null>;
  importCreation(): Promise<CreationImportResult | null>;

  // Sonstiges
  openExternal(url: string): Promise<void>;

  // Events (Main -> Renderer)
  onRunUpdate(cb: (run: PublishRun) => void): () => void;
  onRecorderEvent(cb: (siteId: string, loginId: string, ev: RecorderEvent) => void): () => void;
}
