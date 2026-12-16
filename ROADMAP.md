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
- [ ] Vollstaendige i18n der UI (derzeit deutsch-only)
- [ ] Echte Fotos im Test-Datensatz ersetzen (derzeit Platzhalter-PNGs)

### WICHTIGE FALLSTRICKE (hinterlassene Erkenntnisse)
- ELECTRON_RUN_AS_NODE=1 im Agenten-Environment bricht Electron-Starts — immer clearen
- esbuild wandelt \b in Regex-Literalen in Byte 0x08 um, wenn es im Source als solches geschrieben wurde — Wortgrenzen in Regexes vermeiden oder als new RegExp() schreiben
- Python-Heredocs: bei \b in Strings entstehen Backspace-Bytes — bytegenau pruefen
- Nie nativen Dateidialog automatisieren — immer setInputFiles auf versteckte Inputs
- Absende-Klicks brauchen isSubmit: true, sonst greift die Sicherheits-Pause nicht
