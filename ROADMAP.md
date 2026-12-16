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
