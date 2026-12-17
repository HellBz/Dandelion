# MultiFile Roadmap — Stefans Vision (2026-12-15)

Priorität: funktionale, einfach bedienbare App. Nicht übers Ziel hinausschießen.

## 1) Schnittstellen (Middleware-Fähigkeit)
- **API-Schnittstelle** (lokal, HTTP) — per Schlüssel aktivierbar/deaktivierbar in den Einstellungen
- **MCP-Server an-/abschaltbar** — KI kann dann sagen: „veröffentliche Modell X auf Seite Y"
- KI-gestützte Vervollständigung: MCP fragt fehlende Daten ab oder generiert sie (Tags, Beschreibung selbst erzeugen, wenn nur STL geliefert)
- Slicer-Anbindung: 3MF kommt automatisch aus dem Slicer (Hotfolder/Integration)

## 2) Ausführung
- **Headless-Modus**: Browser unsichtbar, nur bei Problemen sichtbar machen (interaktiver Eingriff)
- Fehlermeldungen/Toasts der Zielseite mitlesen und ins Run-Log (bereits eingefordert)

## 3) Benannte Upload-Slots & semantische Dateitypen
- Upload-Schritte bekommen **Namen** („STL-Upload", „3MF-Upload") statt anonym inputs
- Semantische Bildtypen im Formular: **Coverbild hochkant, Coverbild quer, Galeriebilder, Druckbilder**
- Formular-Eingabe mit **Bildvorschau**, sauber gruppiert und gestylt
- Eintrag/Formular: Tags, Bilder, 3D-Modelle, 3MF ordentlich und vollständig editierbar

## 4) Flow-Editor UX
- **Mehrfachauswahl von Schritten** (nicht nur verschieben): mehrere selektieren + gemeinsam löschen

## 5) In-App-Dokumentation
- Menüpunkt unten in der Navigation: **Dokumentation, MCP-Server, API** — Hilfe direkt in der App

## Offen aus vorheriger Session
- Creality Schritt 2 zu Ende iterieren (Kategorie-Dropdown el-select Popper, Tags, Bilder je Slot, Lizenz, Einreichen)
- FileSource nach Dateiart unterscheiden (model/gcode/image) — Upload-Slots ablösen
- Zwei Upload-Pfade je nach Dateibestand (mit/ohne Slicer-3MF)
- Mehrsprachigkeit UI (DE/EN)

## Ergänzungen Vision (Teil 2)
- **Auto-Erkennung statt Klick-Rekording**: Engine erkennt Formulare auf der Seite selbst (Felder, Uploads, Buttons) und ordnet automatisch zu — Nutzer bestätigt nur noch die Zuordnung statt alles aufzuzeichnen
- **Umbenennung erwägen**: MultiFile -> MultiPublish (Name irreführend, Publishing ist der Kern) — ggf. komplettes Rebranding/Neudenken des Produkts
- **Statistik-Bereich**: Verlauf erweitern um Auswertungen (Erfolge, Plattformen, Zeiten)
- **Ergebnis-URLs sammeln**: Nach dem Absenden die finale Modell-URL erfassen (Creality leitet nach Einreichen auf /model-detail/... weiter!) und pro Run speichern — Übersicht: „für diesen Upload diese URLs auf diesen Plattformen"


## UMSETZUNGSSTAND (Ende der Marathon-Session)

### Fertig und verifiziert
- [x] Creality-Ablauf komplett: 23/23 Schritte grün gegen die echte Seite, Absenden-Pause greift sicher
- [x] Benannte Upload-Slots + Dateiarten-Trennung (datasetKind: model/gcode/image/other)
- [x] Bildrollen-Routing: datasetImageRole coverWide/coverTall/gallery/print — Rollen werden im Eintrag-Editor pro Bild zugeordnet (caption-Kodierung role:xxx)
- [x] Seiten-Fehlermeldungen werden mitgelesen und ins Run-Log geschrieben
- [x] Ergebnis-URLs: nach dem Absenden wird auf Weiterleitung gepollt (max 6s, frueh aussteigen) und die Detail-URL gespeichert; im Verlauf verlinkt
- [x] Lokale Creality-Replik fuer Massentests (scripts/replica/server.ts + test-replica.ts)
- [x] Keeper-Tab: leerer Start-Tab bleibt erhalten, Chrome-Prozess stirbt nicht mehr zwischen Laeufen
- [x] Flow-Editor: Mehrfachauswahl, gemeinsames Loeschen + Verschieben; Upload-Quellen-UI mit Dateiarten + Bildrollen; Slot-Namen
- [x] Formular-Editor: Bilder gruppiert nach Rolle mit Drag-Zuordnung, Rollen-Badges in FormDetail
- [x] getFileDataUrl IPC: echte Thumbnails im Eintrag-Editor
- [x] Lokale REST-API (Port 4173, x-api-key) + echter MCP-Server (Port 4174) — beide in Einstellungen schaltbar, Schluessel regenerierbar
- [x] Headless-Modus in Einstellungen schaltbar (Logins/Recorder immer sichtbar, Runs headless)
- [x] In-App-Doku (Hilfe) + Statistik im Verlauf
- [x] Rebranding MultiPublish (productName; interne IDs und %APPDATA%\multifile bleiben aus Datenkontinuitaetsgruenden)

### Offen / naechste Iteration
- [ ] GitHub-Repo umbenennen HellBz/MultiFile -> HellBz/MultiPublish (ein Klick in den Repo-Settings oder gh auth + gh repo rename)
- [ ] Auto-Erkennung von Formularfeldern auf Seiten (Vision: Engine schlaegt Zuordnung vor, Nutzer bestaetigt nur)
- [ ] Run-IDs in der publish-Antwort der API (flowRunner-Hook)
- [ ] MCP SSE-Stream (derzeit nur POST/JSON, spec-konform)
- [ ] Slicer-Anbindung (3MF automatisch aus Creality Print/Orca uebernehmen)
- [x] Vollstaendige i18n der UI — 20 Sprachen, eigene Sprachpakete importierbar
- [ ] Echte Fotos im Test-Datensatz ersetzen (derzeit Platzhalter-PNGs)

### WICHTIGE FALLSTRICKE (hinterlassene Erkenntnisse)
- ELECTRON_RUN_AS_NODE=1 im Agenten-Environment bricht Electron-Starts — immer clearen
- esbuild wandelt \b in Regex-Literalen in Byte 0x08 um, wenn es im Source als solches geschrieben wurde — Wortgrenzen in Regexes vermeiden oder als new RegExp() schreiben
- Python-Heredocs: bei \b in Strings entstehen Backspace-Bytes — bytegenau pruefen
- Nie nativen Dateidialog automatisieren — immer setInputFiles auf versteckte Inputs
- Absende-Klicks brauchen isSubmit: true, sonst greift die Sicherheits-Pause nicht



## UMSETZUNGSSTAND 2026-12-17 (Autonomie-Tag)

### Zusaetzlich fertig und live verifiziert
- [x] Zeitplan-Uhrzeiten: daily/weekly/interval mit exakter Timer-Engine, naechster-Lauf-Anzeige,
      kein Nachholen verpasster Laeufe, 27/27 Timer-Tests + 24/24 Scheduler-Tests gruen
- [x] Leere Formulare erlaubt, eintragslose Testlaeufe („Kein Eintrag") fuer reine Klick-Ablaeufe
- [x] Creality-Check-in-Ablauf gehärtet gegen die echte Seite: korrekte Selektoren (button.sign-in-btn),
      Cookie-Banner/Glueckwunsch-Dialog optional, bereits-eingecheckt als Skip statt Fehler
- [x] Echter Check-in automatisiert: Serie 174→175 bei user3250256259, kein Captcha
- [x] 23-Schritte-Upload erneut live verifiziert: 23/23 gruen, Absende-Pause erreicht, nichts publiziert
- [x] END-TO-END in der installierten App: Timer feuerte exakt zur eingestellten Zeit,
      alle 8 Logins seriell in 2,5 Minuten eingecheckt, 0 Fehler
- [x] Windows-Autostart aktiviert (Registry electron.app.MultiPublish)
- [x] Produktiv-Job: taeglich 09:00 Check-in fuer alle Logins — laeuft ab morgen vollautomatisch
- [x] Optionale Schritte bekommen max. 4s Timeout (Serienlaeufe haengen nicht an erwarteten Skips)
- [x] Optionale-Schritte-Optimierung: Replik-Regression 3/3 gruen danach
- [x] ANLEITUNG.md komplett auf MultiPublish-Stand
- [x] Installer hash-verifiziert installiert (Silent-NSIS haengt auf diesem System — Direktkopie win-unpacked ist der verlaessliche Weg)

### Noch offen
- [ ] GitHub-Repo umbenennen HellBz/MultiFile -> HellBz/MultiPublish — ein Klick in den Repo-Settings
      (https://github.com/HellBz/MultiFile/settings) oder gh auth login + gh repo rename.
      GitHub leitet alte URLs automatisch um, daher unkritisch.
- [ ] Auto-Erkennung von Formularfeldern auf Seiten (Vision)
- [ ] Run-IDs in der publish-Antwort der API
- [ ] MCP SSE-Stream
- [ ] Slicer-Anbindung
- [ ] Echte Fotos im Test-Datensatz
- [ ] Login-Dublette user7860946679 aufraeumen (beide Profile existieren, harmlos — Stefans Entscheid)

## FEATURE-SPEZIFIKATION: MULTI-LOGIN-SYSTEM — ✅ UMGESETZT (Referenz-Doku)

### Vision (Stefans eigene Worte, sinngemaess)
- Pro Seite (z. B. Creality Cloud) mehrere benannte Logins/Accounts statt nur einer Session.
- Seiten-Uebersicht zeigt statt „angemeldet" die Anzahl der Logins („3 Logins").
- In den Seiten-Informationen einen Bereich „Logins": neuen Login anlegen, umbenennen, loeschen.
- „Login durchfuehren" oeffnet den Browser mit DEM Profil des jeweiligen Logins — Cookies/Sessions werden pro Login gespeichert.
- User-Switch einfach und schnell — beim Veröffentlichen/Ausfuehren waehlt man, MIT WELCHEM Login der Ablauf laufen soll.
- Ablaeufe bleiben login-unabhaengig gleich — derselbe Flow laeuft mit jedem Account.
- Killer-Use-Case: taeglicher Check-in — ein simpler Login-Ablauf, der fuer ALLE Logins einer Seite nacheinander laeuft (z. B. Creality Daily-Rewards).

### Technische Umsetzung
1. Datenmodell: `SiteLogin { id, siteId, name, createdAt, lastUsedAt? }` — neue Collection `data/logins.json` oder eingebettet in sites.json (Entscheid: eigene Datei, Muster wie andere Stores).
2. Browserprofile: `profiles/<siteId>/<loginId>/` statt flach `profiles/<siteId>`. Migration: bestehendes flaches Profil wird zum automatisch erzeugten „Standard-Login" (keine Daten verlieren!).
3. sessionManager: Key wird `<siteId>:<loginId>`; getContext/getPage/newPage bekommen loginId-Parameter (Default: Standard-Login der Seite).
4. runFlow: Options bekommen `loginId`; PublishRun speichert loginId+loginName (Verlauf zeigt, mit welchem Account publiziert wurde).
5. UI SitesView: Karte/Zeile zeigt „N Logins" statt/neben Login-Status.
6. UI SiteDetail: Sektion „Logins" — Liste mit Namen, „Login durchfuehren" (Browser sichtbar oeffnen, manuell einloggen, Session bleibt), Umbenennen, Loeschen (mit Profil-Ordner), „Neuen Login anlegen".
7. UI PublishView/Wizard: pro Zielseite Dropdown „Mit Login: X". Bonus Stefan-Use-Case: Checkbox „Fuer alle Logins ausfuehren" — die serielle Warteschlange wiederholt den Lauf je Login.
8. API/MCP: publish-Endpunkt bekommt optional `loginIds` bzw. `allLogins: true`.
9. Verlauf: Login-Name pro Run anzeigen.
10. i18n: alle neuen UI-Texte in 20 Sprachen; check-i18n muss gruen bleiben.
11. Tests: Replik-Test um Login-Wechsel erweitern (zwei Logins, gleiche Seite, getrennte Cookies nachweisen — z. B. Replik setzt Session-Cookie je Profil und zeigt ihn an).


## FEATURE-SPEZIFIKATION: AUTOSTART-SCHEDULER — ✅ UMGESETZT (Referenz-Doku)

### Vision
- App startet mit Windows (Autostart-Toggle in Einstellungen).
- Beim App-Start koennen ausgewaehlte Ablaeufe automatisch ausgefuehrt werden.
- Kombiniert mit Multi-Login + Headless: taeglicher Check-in aller Accounts ohne ein einziges Fenster.

### Umsetzung
1. **Windows-Autostart**: Electron `app.setLoginItemSettings({ openAtLogin })` — Toggle in Einstellungen, Status anzeigen. Zusaetzlich Option „minimiert/unsichtbar starten" (Fenster nicht zeigen beim Autostart, Tray-Icon optional — wenn Tray zu viel: Fenster einfach normal, dokumentiert).
2. **Run-at-Start-Konfiguration**: Pro Flow optional `runAtStartup: true` (+ `startupLoginIds`/`allLogins` analog Multi-Login) — oder eigene „Zeitplaene"-Sektion in den Einstellungen mit Liste von Jobs {flowId+siteId, loginId|allLogins, datasetId optional}. Einfachste saubere Loesung waehlen; beim App-Start nach kurzer Verzoegerung (~10s, damit Login/Netz bereit) seriell abarbeiten, Ergebnisse landen im Verlauf.
3. **Sicherheit**: Auto-Runs beim Start NIEMALS final absenden ohne autoSubmit — Check-in-Ablaeufe haben eh kein isSubmit. Warnung in der UI.
4. **Headless kombinierbar**: laeuft Headless aktiv, ist der ganze Vorgang unsichtbar.
5. i18n alle neuen Texte in 20 Sprachen, check-i18n gruen.
6. Tests: LoginItemSettings mockbar/testbar, Startup-Run-Queue gegen Replik.


## FEATURE-SPEZIFIKATION: ZEITPLAN-UHRZEITEN — ✅ UMGESETZT (Referenz-Doku)

### Vision
Das Programm laeuft fast autonom: Es ueberwacht selbst die Uhrzeit und startet Ablaeufe zu festgelegten Zeiten — z. B. taeglich 09:00 Check-in auf allen Accounts. Kombiniert mit Windows-Autostart + Headless laeuft alles ohne ein einziges sichtbares Fenster.

### Ausgangslage (bereits gebaut)
- Windows-Autostart-Toggle in Einstellungen (app.setLoginItemSettings)
- Startup-Jobs in data/scheduler.json: laufen ~10s nach App-Start, seriell, mit Login-Expansion, autoSubmit immer false
- Persistenz in src/main/schedulerStore.ts, Ausfuehrung src/main/startupScheduler.ts, UI SchedulerSettings.tsx

### Erweiterung
1. **Job-Modell erweitern** um Zeitplan-Felder: `schedule: { type: 'startup' | 'daily' | 'weekly' | 'interval', time?: 'HH:MM', weekdays?: number[], intervalMinutes?: number }`. Bestehende Jobs = type startup (Migration trivial).
2. **Timer-Engine im Main-Prozess**: ein zentraler Tick (z. B. alle 30-60s oder exakter setTimeout auf naechsten Job) prueft faellige Jobs und reiht sie in die bestehende serielle Publish-Queue ein. `lastRunAt` pro Job speichern gegen Doppel-Trigger. Verpasste Runs waehrend die App aus war: NICHT nachholen (oder optional konfigurierbar — Default nein, sonst Ueberraschungspublikationen).
3. **UI SchedulerSettings**: Pro Job Zeitanlage — Typ-Auswahl (Beim Programmstart / Taeglich um / Woechentlich / Alle X Minuten), Uhrzeit-Feld, Wochentage-Auswahl. Uebersichtsliste zeigt „naechster Lauf: …" wenn moeglich.
4. **Sicherheit unveraendert**: Zeitgesteuerte Runs niemals final absenden (autoSubmit false), Verlauf dokumentiert alles.
5. **Voraussetzung klar kommunizieren**: Die App muss laufen, damit Zeiten greifen — deshalb die Kombination mit Autostart. Hinweistext in der UI.
6. i18n alle neuen Texte in 20 Sprachen, check-i18n gruen. Tests: Timer-Engine mit verkuerzten Intervallen/Mock-Zeit gegen Replik, Verhalten bei App-Neustart, kein Doppel-Trigger.
