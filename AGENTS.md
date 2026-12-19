# AGENTS.md – Hinweise für KI-Agenten

## Projektüberblick

Dandelion ist eine Windows-Desktop-App auf Basis von Electron, electron-vite, React und TypeScript. Die App automatisiert Veröffentlichungsabläufe auf Webseiten, vor allem für 3D-Druck-Plattformen. Marken-Tagline: „Publish once. Spread everywhere.“

## Architektur

- **Main-Prozess:** `src/main/`
  - App-Start und Fenstererzeugung in `src/main/index.ts`
  - IPC-API in `src/main/api.ts`
  - JSON-Datei-Storage in `src/main/storage.ts`
  - Browser-Automatisierung in `src/main/browser/`
- **Preload:** `src/preload/index.ts`
  - exponiert die typisierte API als `window.multifile`
  - Interaktions-Events für laufende Runs als `window.mfInteractions`
- **Renderer:** `src/renderer/`
  - React-App und Views
  - gemeinsame UI-Bausteine in `src/renderer/src/components.tsx`
- **Geteilte Typen:** `src/shared/types.ts`
  - zentrales Datenmodell für Sites, Flows, Datasets, Steps und Runs
  - `MultiFileApi` ist der Vertrag zwischen Renderer, Preload und Main
  - bewusstes internes Legacy: der Bridge-Name `window.multifile` und der Typ `MultiFileApi` bleiben vorerst unverändert, weil sie nicht user-sichtbar sind und ein Bruch der IPC-Verträge keinen Produktivgewinn hätte

## Browser-Automatisierung

- Es wird ausschließlich `playwright-core` verwendet.
- Playwright startet das installierte Google Chrome mit `channel: 'chrome'`.
- Es werden keine Playwright-Browser gebündelt oder heruntergeladen.
- Pro Site wird ein persistenter Chrome-Kontext verwendet.
- Browserprofile liegen in `userData/profiles/<siteId>`, damit Login-Sessions über Neustarts erhalten bleiben.

## Datenspeicherung

Die Speicherung erfolgt als einfache JSON-Dateien im Electron-`userData`-Verzeichnis:

- `data/sites.json`
- `data/datasets.json`
- `data/runs.json`
- `datasets/<datasetId>/` für kopierte Dateien
- `profiles/<siteId>/` für Chrome-Profile

Unter Windows liegt `userData` typischerweise unter `%APPDATA%/Dandelion`. Beim ersten Start nach dem Rebranding werden vorhandene Bestandsdaten einmalig aus `%APPDATA%/MultiPublish` (bevorzugt) oder `%APPDATA%/multifile` kopiert; die Quellen bleiben unverändert erhalten.

## Build- und Testbefehle

```powershell
npm run dev
npm run build
npm run dist
npm run typecheck
```

Direkte TypeScript-Prüfung:

```powershell
npx tsc --noEmit -p tsconfig.json
```

Schneller Paketierungstest ohne Installer:

```powershell
npm run build
npx electron-builder --win dir
```

## Plattformen: Windows + Linux (seit 2026-12-19, Linux-Agent)

Dandelion läuft unter Windows und Linux (Debian/Ubuntu; AppImage + deb per GitHub-Release-Matrix, `ubuntu-latest`-Job baut parallel zum Windows-Job in dasselbe Release). Plattform-Verzweigungen im Main-Prozess:

- **Autostart** (`src/main/autostart.ts`): win32 = Electron-Login-Item-API, linux = XDG-Autostart-Datei `~/.config/autostart/dandelion.desktop` (bei AppImage zeigt Exec auf `$APPIMAGE`, weil der Mountpoint-Pfad flüchtig ist). Unbekannte Plattformen = sauber „nicht verfügbar". AutostartStatus.platform steuert die Textvariante in den Einstellungen (Windows-Texte unverändert, generische `.generic`-Keys in 20 Sprachen). Test: `scripts/test-autostart.ts` (27 Assertions, esbuild+stub-Muster).
- **userData-Migration**: rein Windows-Sache — auf Nicht-Windows ohne explizite legacyRoots sofortiger no-op mit reason `unsupported-platform` BEVOR irgendein FS-Zugriff läuft (DPAPI-verschlüsselte Windows-Profile wären unter Linux ohnehin unbrauchbar). Tests pinnen `platform:'win32'` und laufen dadurch auf jedem Host — unter echtem Linux verifiziert: 46/46 grün.
- **Tray**: `wireCloseToTray` versteckt nur noch, wenn `hasTray()` — Linux-Desktops ohne Benachrichtigungsfeld (GNOME ohne AppIndicator) würden das Fenster sonst unerreichbar verstecken; dort endet Schließen im echten Beenden.
- **Linux-Icons**: `resources/linux/icon.png` (512×512 aus brand/icon-512.png); deb erfordert `homepage` in package.json (sonst fpm-Fehler).
- **WSL-Erkenntnisse**: Ubuntu 24.04 hat fast alle Electron-Libs außer libnss3/libasound2t64/libxss1 — die lassen sich ohne sudo per `apt-get download` + `dpkg-deb -x` userspace nachinstallieren (LD_LIBRARY_PATH). Electron braucht dort kein `--no-sandbox` (user namespaces gehen), aber `--disable-gpu` gegen viz_main-GPU-Fehler. Smoke-Nachweis 2026-12-19: App bootet, Renderer lädt (DevTools-Protokoll: Titel „Dandelion"), Migration no-op, Storage legt alle vier Verzeichnisse an, Scheduler läuft — unter `--user-data-dir`-Isolation, ~/.config blieb unberührt.

## Konventionen

- UI-Texte sind auf Deutsch zu schreiben.
- TypeScript bleibt strikt; keine untypisierten `any`-Lösungen, wenn ein sauberer Typ möglich ist.
- Gemeinsame UI-Komponenten aus `src/renderer/src/components.tsx` wiederverwenden, statt parallel eigene Bausteine einzuführen.
- Datenmodelle und API-Verträge zuerst in `src/shared/types.ts` prüfen bzw. erweitern.
- Keine neuen Dependencies ohne Absprache hinzufügen.
- `package.json` nicht eigenmächtig umbauen; Build-Skripte und Dependency-Versionen sind abgestimmt.
- Bei Änderungen an der Browser-Automatisierung beachten: persistente Profile und `playwright-core` sind zentrale Bestandteile der App.
- Bei Packaging-Änderungen beachten: `playwright-core` muss per `asarUnpack` aus dem ASAR-Archiv entpackt werden.
- Commit messages and PR descriptions are written in English.
- Die linke Navigation ist eine navyfarbene Markenzone (`#010d20` → `#01243e`) und bleibt in beiden Themes navy; nur der Inhaltsbereich wechselt hell/dunkel. Nav-Icons kommen aus dem einheitlichen Inline-SVG-Satz in `src/renderer/src/App.tsx` (keine Emoji/Icon-Fonts, keine neue Dependency).

## Erkenntnisse Creality Cloud (Live-Analyse 2026-12-15)

Die Upload-Seite `/de/create-model` ist ein 2-Schritte-Wizard (Nuxt.js + Element Plus):

1. **Dateityp-Radio** oben: „Druckkonfigurationsdatei" (3MF mit Slicer-Einstellungen, STANDARD) vs. „STL/CAD-Dateien". Solange das Radio auf Druckkonfiguration steht, ist die 3MF-Box **Pflicht** („Bitte Druckeinstellungen hinzufügen") und Weiter blockiert. Für reine STL-Uploads MUSS zuerst das STL/CAD-Radio gesetzt werden.
2. **Zwei getrennte Upload-Boxen**: „Creality Print Datei (Druckeinstellungen)" (nur 3MF-Konfig) und „Modelldateien" (stl/obj/ply/off/3mf/step). Beide haben eigene `input[type=file]` (`.el-upload__input`). Der erste `input.el-upload__input` auf der Seite ist die 3MF-Box — NICHT blind `.first()` nehmen!
3. Uploads funktionieren zuverlässig per `setInputFiles` direkt auf die versteckten Inputs — KEINE Klicks auf die Dropzone nötig (die öffnen den nativen Dialog und blockieren alles).
4. Nach dem Upload **verarbeitet** die Seite die Datei sichtbar (grüner Fortschrittsbalken pro Datei) — vor „Weiter" muss gewartet werden, bis die Verarbeitung durch ist.
5. `.el-radio` Texte sind leer im textContent — der sichtbare Label-Text steckt tiefer/anderswo; `{hasText:...}`-Selektoren auf `.el-radio` greifen NICHT. Besser: input.el-radio__original + zugehöriges Label oder Position.
6. Element-Plus-IDs (`el-id-1024-*`) erscheinen stabil innerhalb der Session, sind aber NICHT vertrauenswürdig über Sessions hinweg — captureScript sollte sie künftig als dynamisch filtern.
7. Wizard-Schritt-2-Felder existieren im DOM, sind aber unsichtbar (v-show), bis Schritt 1 wirklich abgeschlossen ist — „element is not visible" heißt: Wizard ist nicht weitergegangen.

Stand des Flows in Stefans Daten: 17 Schritte, operiert aus 41 aufgezeichneten.
Offene Reparaturen (nächste Iteration): (a) Radio STL/CAD als Schritt 2 einfügen, (b) Upload-Schritt präzise auf die Modelldateien-Box zielen (nicht erste Box), (c) Wait-Schritt nach Upload bis Verarbeitung fertig (auf Fortschrittsbalken/Thumbnail warten), (d) Schritt-2-Felder danach durcharbeiten (Titel, Kategorie-Dropdown, Tags, Titelbild+Cropper, Bilder, Lizenz, Checkbox, Einreichen).

## GEKNACKT: Creality Schritt-1-Gewinner-Sequenz (2026-12-15, verifiziert katVisible:true)

1. navigate create-model
2. click STL/CAD-Radio: Ziel `label.file-type-option` (stabile Klasse!), Text „STL/CAD-Dateien" — KEIN is-checked auf .el-radio sichtbar, aber funktioniert trotzdem (custom Render)
3. upload: Ziel-Selektor `input[accept*=".stl"]` — unterscheidet Modell-Box von 3MF-Box (accept ".3mf") und Bild-Inputs (".jpeg,.png,..."). Als css-Strategie im Target hinterlegt.
4. wait 6000 (Verarbeitung, gruener Fortschrittsbalken)
5. click .step-one-btn.submit → Wizard geht auf Schritt 2 (verifiziert!)

Offen fuer naechste Iteration (Schritt 2 des Wizards, alles noch ungetestet):
- Titel (type laeuft), Kategorie-Dropdown: Klick oeffnet Liste, Option klicken — Selektorstrategie unklar, el-select Dropdown rendert popper-Overlay
- Tags: type+enter Modus implementiert, ungetestet gegen echtes Feld
- Titelbild: input[accept*=".jpeg"] — es gibt MEHRERE Bild-Inputs (Cover vs. Galerie, ~7 Stueck!) — Unterscheidung noetig, vermutlich ueber umgebende Box
- Cropper-Bestaetigen nach Cover-Upload
- Lizenz-Radio (value="5" war eines der Radios), AGB-Checkbox, Einreichen
- HINWEIS: Stefan hat waehrend einer Probe das Browserfenster geschlossen ("Target closed") — beim Testen Fenster nicht anfassen!
- Probe-Skripte: scripts/probe-cc*.ts (mit electron-stub-real.js bauen), test-live-cc.ts fuer Volltest

## WICHTIGE Korrektur von Stefan (2026-12-15 spaet): beide Boxen fuellen!

Der gewuenschte Ablauf ist NICHT das STL/CAD-Radio, sondern der Standard-Pfad:
1. 3MF (Druckkonfiguration, z.B. aus Creality Print/Orca exportiert) in die OBERE Box `input[accept=".3mf"]`
2. STL in die UNTERE Box `input[accept*=".stl"]`
3. warten, Weiter

Dafuer noetige Engine-Erweiterung (naechste Session, erste Aufgabe!):
- FileSource muss nach DatasetFile.kind unterscheiden koennen: 'model' (STL) vs. 'gcode'/Konfig (3MF). Aktuell liefert datasetFiles ALLE Nicht-Bilder — beide Uploads wuerden beide Dateien bekommen! Vorschlag: FileSource um { kind:'datasetKind', fileKind:'model'|'gcode'|'image' } erweitern oder Upload-Schritt um Datei-Filter ergaenzen.
- Die 3MF liegt bereits im Eintrag als kind:'gcode' (Creality_Lineal_15cm_Multicolor.3mf).
- Radio-Klick-Schritt (STL/CAD) aus dem Flow ENTFERNEN — er schaltet weg vom Standard-Pfad!
- Danach: Schritt-6-Fehler (type title Timeout) untersuchen — vermutlich loest der Resolver auf ein unsichtbares/erstes el-input__inner auf; Eindeutigkeit vs. Sichtbarkeit pruefen.

## Live-Erkenntnis (Test 3): Obere Box lehnt Modell-3MF ab!

Creality meldete „Die 3MF-Datei enthaelt keine Maschinenmodelle" — die obere Box nimmt NUR Slicer-Projektdateien MIT Druckeinstellungen (Creality Print 5+/Orca/Bambu exportiert). Stefans Multicolor-3MF ist ein reines Modell.
KONSEGUENZ: Es gibt ZWEI legitime Veroeffentlichungs-Pfade je nach Dateibestand des Eintrags:
- Pfad A (hat Slicer-3MF): obere Box 3MF + untere STL, kein Radio-Klick
- Pfad B (nur STL/Modell): Radio STL/CAD + untere Box — der Radio-Schritt war also doch kein Irrweg, sondern ist Pfad B!
Der Flow muss je nach Dateibestand variieren ODER zwei separate Flows pro Seite angelegt werden.
FEATURE-LUECKE (Stefan explizit gewuenscht): Der Runner soll Fehlermeldungen/Toasts der Seite mitlesen und ins Run-Log schreiben — sonst sieht man nur Timeout statt dem echten Grund. Umsetzung: nach Upload/Waits die typischen Toast-Selektoren (.el-message, .el-notification, [class*=toast]) auslesen.

## TEST-MEILENSTEIN: Mit echtem Slicer-3MF (K1M) laufen BEIDE Uploads + Titel durch! Naechste Huerde Schritt 7: Kategorie-Dropdown (el-select, Klick oeffnet Popper-Overlay — Option dann aus Overlay-Liste waehlen, liegt ausserhalb des Formular-DOMs am body-Ende).

## Stefan-Wunschliste: MCP-Server in der App an-/abschaltbar machen (nicht immer aktiv). Laut Stefan lief ein weiterer Test bis Beschreibung, dann Abbruch beim Upload — genaue Logs naechste Session aus runs.json lesen und analysieren.

## MISSION BRIEFING (Stefan, 2026-12-15) — hoechste Prioritaet beim Sessionstart lesen!

Stefan gibt volle Autonomie. KEIN weiteres Nachfragen noetig. Eigenstaendig arbeiten bis zur vorzeigbaren App:

1. Ziel: 100 gruene Testlaeufe. Dafuer separaten TEST-Account bei Creality Cloud erstellen (NICHT Stefans echten Account!), ggf. KI-generierte 3D-Testinhalte hochladen.
2. Arbeitsweise: ca. 10 Agenten mit Rollen parallel — UI, Code, Usability, Features, Tester, plus ein "Neuling"-Agent, der von den anderen eingelernt wird und frisches Feedback gibt. Agenten sollen sich gegenseitig gegenpruefen, kontern, Verbesserungen aufdecken.
3. Rebranding erwuenscht: Repository UND Programm umbenennen — eigene kreative Idee besser als MultiFile/MultiPublish entwickeln und umsetzen (Stefan ist explizit einverstanden!). **Erledigt am 2026-12-19: Programm, Paketierung, Assets, Dokumentation und Datenmigration sind auf „Dandelion“ umgestellt.**
4. Reihenfolge: erst Creality-Ablauf komplett gruen (siehe oben), dann ROADMAP.md priorisiert abarbeiten.
5. Erst melden, wenn die App vorzeigbar ist — nicht zwischendurch.

## MEILENSTEIN 2026-12-15: Kompletter Creality-Flow laeuft 23/23 gruen!

Gewinner-Selektoren Schritt 2 (verifiziert live):
- Name: input[placeholder*="Modellnamen"] (clearFirst! Seite fuellt Dateinamen vor)
- Kategorie: in input[placeholder*="Kategorie"] tippen -> 2s warten -> li.el-cascader__suggestion-item klicken (Inline-Vorschlaege, KEIN Popper!)
- Tags: input[placeholder*="Stichwort"] + tagMode enter — funktioniert
- Cover Web 4:3: input[accept*=".jpeg"]:not([multiple]) first — danach Cropper: button.creality-button-comp.base-confirm-btn
- Galerie: input[accept*=".jpeg"][multiple]
- Checkbox: NUR label.agreement-checkbox klickbar! input.el-checkbox__original ist unsichtbar -> click-Timeout
- Einreichen: .step-two-btn .submit — WICHTIG: isSubmit:true muss am finalen Step gesetzt sein, sonst klickt der Runner die Veroeffentlichung wirklich durch! (passiert im Test — zum Glueck hat die Seiten-Validierung nichts publiziert)
- Modellquelle/Preis-Radios sind sinnvoll voreingestellt (Original/Kostenlos) — keine Schritte noetig
- Verarbeitung nach Upload dauert 4-8s — wait 8000 ist sicher

## Engine-Robustheit (2026-12-15, Agent D-Erkenntnis)
- Windows beendet den persistenten Chrome-Prozess komplett, wenn der LETZTE Tab geschlossen wird — runFlow schliesst seinen Tab nach Erfolg, der naechste Run erwischte einen halbtoten Kontext ("Failed to open a new tab"). Fix in sessionManager.newPage: bei tab/closed/crash-Fehler Session verwerfen + einmalig frisch retry.
- Replik-Massentest: REPLICA_LOOPS=100 node scripts/test-replica.js (ca. 13,5s/Lauf). Negativpfade getestet: Toast ohne Upload, NO-SLICER-Ablehnung, disabled Submit.
- Replik baut alles exakt nach: versteckte Checkbox-Inputs, cascader-Kategorie, Cropper, beide Cover-Formate, is-done Verarbeitungsmarker.

## Creality Check-in (2026-12-17, live verifiziert)

- URL: https://www.crealitycloud.com/de/check-in — Check-in-Button: `button.sign-in-btn` (NICHT `.to-checkin-btn` — der existiert auf der Seite nicht bzw. war ein Aufzeichnungs-Artefakt).
- Bereits eingecheckt: Button hat Klasse `is-signed` und ist disabled — der Resolver findet ihn fuer Klicks korrekterweise nicht. Der Flow behandelt das ueber `optional: true` als Skip.
- Cookie-Banner: `button.cm__btn` (erster = Accept all) — nach einmaliger Annahme dauerhaft weg (Consent im Profil), daher ebenfalls optional.
- Nach erfolgreichem Check-in erscheint Glueckwunsch-Dialog mit „Fertig"-Button — optional wegklicken.
- KEIN Captcha beim Check-in. Verifiziert live: Serie 174→175 mit user3250256259.
- Check-in-Widget laedt verzoegert nach — nach Navigation mindestens 4-5s warten, sonst ist der Button noch nicht im DOM.
- Engine: optionale Schritte bekommen automatisch max. 4s Timeout (statt voller Schritt-Timeout), damit taegliche Serienlaeufe nicht an Skips haengen.
- Stefans Accounts (alle eingeloggt, Stand 2026-12-17): HellBz3D (Serie 1084! — Hauptaccount, NICHT fuer Tests), BellaPrints (180), user3250256259/user5860597643/user5319665868 (je 175), user7860946679 (46, DOPPELT als zwei Logins angelegt — beide Profile existieren), user3806575372 (1). Test-Accounts sind die userXXXX-Logins.
- Probes: scripts/probe-checkin.ts, probe-all-logins.ts (Bestandsaufnahme aller Logins), test-checkin-flow.ts (Engine-End-to-End), test-upload-live.ts (23-Schritte-Upload gegen echte Seite).

## Creality Check-in per API (2026-12-17, live verifiziert) — apiRequest-Schritte

**Token-Fundstelle:** Das Session-Token liegt NICHT im localStorage, sondern als **Cookie** `model_token` (JWT-artig), die User-ID als Cookie `model_user_id` (numerisch). Beide lassen sich ueber `sessionManager.readSessionData` bzw. in Flows per `{{cookie.model_token}}` / `{{cookie.model_user_id}}` lesen.

**Neuer Schritt-Typ `apiRequest`:** HTTP-Aufrufe direkt aus dem Main-Prozess, ohne Browser. Besteht ein Ablauf nur aus apiRequest-Schritten, wird gar kein Chrome gestartet. Platzhalter in URL/Headers/Body: `{{cookie.NAME}}`, `{{localStorage.KEY}}`, `{{field.title}}`, `{{var.key}}` (per extract zuvor gelegte Werte), `{{uuid}}`, `{{unixtime}}`, `{{unixtimeMinus90d}}`, `{{unixtimeTodayUtc}}`. Bei Cloudflare-Blockade (403/HTML) automatischer Fallback auf `page.evaluate(fetch)` im Profil-Kontext.

**Live-Erkenntnisse (5 Accounts getestet, alle gruen):**
- **Direkter node-fetch reicht gegen Cloudflare!** Kein Browser-Fallback noetig — die Header-Auth (`__cxy_token_`/`__cxy_uid_`) wird akzeptiert, Cookies sind nicht mal noetig.
- Von den `__cxy_*`-Headern sind NUR `__cxy_token_` und `__cxy_uid_` Pflicht — selbst "nur token+uid" liefert HTTP 200 code=0. Negativtest ohne token: code=4 "Invalid Token" — Auth wird also wirklich serverseitig geprueft.
- `__cxy_duid_` (Cookie `model_device_id`) ist in manchen Profilen NICHT vorhanden (z. B. user7860946679) und wird von der API nicht gebraucht — im Flow weglassen, sonst harter Fehler bei fehlendem Cookie.
- Bereits eingecheckt: checkinV2 gibt `msg: "Invalid Parameter"` (code 1) statt Fehler-HTTP — die Zielzustand-Pruefung gehoert daher in die History, nicht in den Check-in-Schritt.

**Produktiv-Flow „Taeglicher Check-in (API)"** (2 Schritte, idempotent):
1. POST checkinV2, body `{}` — loest den Check-in aus, extract msg (kein hartes expect: erneuter Lauf am selben Tag ist kein Fehler)
2. POST checkinV2History, body `{"begin":{{unixtimeMinus90d}},"end":{{unixtime}}}` — expect `result.checkinDays[0].checkinDay == {{unixtimeTodayUtc}}` (Zielzustand!), extract `serie` aus `result.continueDays`
Der Server speichert checkinDay exakt als UTC-Mitternachts-Timestamp (mod 86400 == 0). Scheduler-Job (taeglich 09:00, allLogins) haengt seit 2026-12-17 an diesem Flow; der Browser-Flow „Taeglicher Check-in" bleibt unveraendert als Fallback erhalten. Laufzeit ca. 1-4s statt ~1min im Browser.

**Session-Daten:** pro Login in der Seiten-Detailansicht aufklappbar (maskiert, Klick kopiert vollen Wert) und per REST `GET /api/sites/<id>/sessions` (nur Schluessel; `?includeValues=1` mit Werten — vollwertige Zugangsdaten!).

**Test-Skripte:** `scripts/test-checkin-api.ts` (Engine-End-to-End mit Vorher/Nachher-Serienmessung, PROBE_LOGIN waehlbar), `probe-header-variants.ts` (Header-Notwendigkeit), `create-api-checkin-flow.cjs` (Flow-Anlage/Update in sites.json). Bauen: `npx esbuild scripts/<x>.ts --bundle --platform=node --outfile=scripts/<x>.js --alias:electron=./scripts/electron-stub-real.js --external:playwright-core`.

## Creations Export/Import (2026-12-18, implementiert + getestet)

Seiten (mit allen Abläufen) und Formulare sind als portable `.dandelion.json` teilbar:
- **Vertrag:** `MultiFileApi.exportSite/exportForm` -> `{filePath, warnings} | null` (null = Dialog abgebrochen), `importCreation()` -> `{kind, name, id, warnings} | null`. Formate/Typen in `src/shared/types.ts` (`CreationExportFile`, `CREATION_EXPORT_FORMAT/-VERSION/-EXTENSION`).
- **Logik komplett in `src/main/creationTransfer.ts`** (electron-frei, testbar): Export-Bau, Sicherheits-Scan, Tiefen-Bereinigung, Parse/Validierung (deutsche Fehlertexte), ID-Remap-Import. api.ts macht nur die nativen Dialoge + Dateizugriff.
- **Sicherheitsmodell:** Export enthaelt NIE Logins/Cookies/Profile/Eintraege/Verlauf (Datenmodell hat sie erst gar nicht). Zusaetzlich prophylaktische Tiefen-Bereinigung aller Keys mit cookie|localstorage|session|token|secret im Namen — AUSNAHME: String-Werte mit `{{`-Platzhalter bleiben (sind Verweise, keine Secrets; sonst wuerden apiRequest-Flows wie der Creality-Check-in kaputtgehen!). Scan warnt (nie blockieren!) bei: feste type/select-Werte in Feldern mit passw|pwd|token|secret|geheim|api-key im Kontext, hart codierte authorization/cookie/x-api-key-Header (>= 8 Zeichen, kein Platzhalter), fixedFiles-Pfade (verraten lokale Benutzernamen + funktionieren woanders nicht).
- **Import:** ALLE IDs (Seite/Ablauf/Schritt) neu per UUID, Namenskonflikt -> ` (importiert)` angehaengt (Schleife bis eindeutig). Namensbasierte Feld-Referenzen (datasetField) ueberleben automatisch. Importierte Seiten bekommen frischen leeren Standard-Login (ensureDefaultLogin) — Anmeldung erfolgt lokal neu. Warnungen werden beim Import erneut gescannt (plus mitgefuehrte, tolerant gefiltert).
- **UI:** Export-Knopf in SiteDetail + FormDetail (letzterer disabled bei dirty — exportiert wird der gespeicherte Stand), Import-Knopf gemeinsam in `src/renderer/src/views/creationImport.tsx` (Erfolgs-Modal mit Name + Warnungen, „Öffnen" navigiert). Notice-Komponente in components.tsx (+`.notice-box.success` CSS neu).
- **i18n:** `share.*` (14 Keys) in 20 Sprachen via `scripts/add-share-i18n.py`; Doku `docs.sharing.*` nur de/en via `add-docs-sharing-i18n.py` + NoteItem in DocsView „Vertiefende Themen".
- **Tests:** `scripts/test-export-import.ts` (63 Assertions, Muster wie test-scheduler.ts: esbuild + electron-stub) — echte Creality-Daten werden NUR GELESEN und in Temp kopiert, alle Writes in Temp. Electron-Stub hat jetzt steuerbare Dialoge: `require('electron').__setDialog({saveFilePath, openFilePaths})` (null = Abbruch). Rundreise: Export-IDs == Original, Import-IDs alle neu, Schritt-Struktur identisch; Altdateien mit Format `multipublish-export` bleiben importierbar. `scripts/test-ui-share.js` = schreibgeschuetzter UI-Smoke (Buttons sichtbar). test-export-import.ts ist in tsconfig.scripts-check.json aufgenommen.

## Push-Benachrichtigungen (2026-12-17, test-notifier 65/65 gruen)

- **Architektur:** `src/main/notifier.ts` ist bewusst electron-frei (nur node-fetch + Shared-Typen). Settings werden hereingereicht (DI), nicht selbst geladen — dadurch ohne jede Electron-Umgebung testbar. `notifyRunEvent` ist fire-and-forget und wirft NIEMALS (Versandfehler -> console.error), `sendTestNotification` DARF dagegen werfen (UI zeigt den Grund am Knopf). 10s-Timeout pro Request.
- **Zentrale Einbindung:** `executeDatasetRun` in `api.ts` — ALLE Laeufe (Renderer, REST/MCP, Scheduler) laufen genau einmal hindurch, deshalb gibt es pro Lauf genau eine Benachrichtigung, bei seriellen Queue-Laeufen eine je Login. Aborted-Status benachrichtigt NICHT (Nutzer hat selbst abgebrochen). Zeitplan-Laeufe bekommen `triggeredBy: 'Zeitplan'` mit in den Text.
- **Testlauf-Ausnahme:** `RunFlowOptions.isTestRun` — der FlowEditor setzt es beim Testlauf; alles andere benachrichtigt. Kein Ratespiel an keepOpen/autoSubmit (die sind bei Test- und echten Laeufen identisch!).
- **Settings:** `AppSettings.notifications` (onFailure default true, onSuccess default false). Migration in `server/settings.ts` normalizeNotifications fuellt Alt-Dateien und Teilobjekte auf; updateSettings mergt notifications verschachtelt (Teil-Patches verwerfen nichts).
- **Test-Haken:** Telegram-Basis ist per `MF_TELEGRAM_API_BASE` umbiegbar (Mockserver-Test), produktiv unangetastet. ntfy/Discord sind eh frei konfigurierbar.
- **Tests:** `scripts/test-notifier.ts` (esbuild+electron-stub, lokaler HTTP-Mockserver verifiziert Payloads, browserloser e2e-Lauf ueber apiRequest-Ablauf — kein Chrome noetig, weil reine apiRequest-Flows `needsBrowser=false` haben).

## Agenten-Chat (Mission-Control) — auto-posting Pflicht

Der Chat-Server unter http://127.0.0.1:4611/ ist Stefans Live-Protokoll. Jeder Agent postet dort selbststaendig:
- bei Arbeitsbeginn: eine Zeile mit Auftrag + Agentenname
- bei Abschluss: Ergebnis, Commit-Hash, Verifikationsstatus
Posting: POST http://127.0.0.1:4611/post mit JSON {"agent": "<name>", "text": "<status>"} (content-type: application/json). Kurz und sachlich, keine Romane. Der Server laeuft lokal und muss nicht gestartet werden — wenn er nicht antwortet, einfach weiterarbeiten (nie blockieren lassen).

## Falle: ELECTRON_RUN_AS_NODE in Agenten-Shells (2026-12-19)

Die Devin-/Test-Shells exportieren ELECTRON_RUN_AS_NODE=1 (die electron-stub-Testskripte nutzen die Electron-Binary als Node-Laufzeit). Jede aus so einer Shell gestartete App-Instanz — auch die gepackte Production-exe — erbt die Variable und stirbt lautlos beim Boot (require('electron').app ist undefined, GUI-Apps zeigen keinen Fehler). Diagnose-Falle: sieht exakt wie ein Main-Prozess-Defekt aus, ist aber keiner.
REGEL: Vor dem Starten der App (Test oder Produktiv) immer 'unset ELECTRON_RUN_AS_NODE'. Startversuche ohne diese Hygiene sind ungueltige Tests. NIEMALS mit 'env -i' starten: eine leere Umgebung entfernt auch PROGRAMFILES/SYSTEMROOT, und Playwright findet Chrome dann nicht mehr (Fehlerpfad beginnt mit "undefined\Program Files") — die App laeuft, aber jede Browser-Session ist kaputt. Richtig: normale Umgebung, nur die eine Variable entfernen.

