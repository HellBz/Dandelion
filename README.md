# MultiFile

MultiFile ist eine Desktop-App zum automatisierten Veröffentlichen auf mehreren Webseiten – insbesondere auf 3D-Druck-Plattformen, grundsätzlich aber auch auf anderen Websites mit wiederkehrenden Upload- oder Formularabläufen.

Die App speichert Login-Sessions pro Webseite, zeichnet Klick- und Eingabeabläufe als wiederverwendbare Flows auf und spielt diese später mit Datensätzen automatisch ab. Ein Datensatz kann Titel, Beschreibung, Kurzbeschreibung, Tags, Bilder, 3D-Modelle, Druckdateien und weitere Dateien enthalten.

## Features

- Verwaltung mehrerer Ziel-Webseiten mit eigener Basis- und Login-URL
- Persistente Chrome-Profile pro Webseite, damit Login-Sessions erhalten bleiben
- Aufzeichnung von Klicks, Eingaben, Tastendrücken, Datei-Uploads und Navigationen
- Element-Picker mit mehreren Erkennungsstrategien, damit Elemente auch bei kleineren Seitenänderungen wiedergefunden werden können
- Flow-Editor für geordnete Veröffentlichungsabläufe
- Datensätze mit Titel, Beschreibungen, Tags, Bildern, 3D-Modellen, G-Code und sonstigen Dateien
- Automatisiertes Ausfüllen und Hochladen über das installierte Google Chrome
- Optionaler manueller Submit bzw. optionale Benutzerbestätigung während eines Laufs
- Verlauf mit Status, Schritt-Logs und erkannten Ergebnis-URLs

## Voraussetzungen

- Node.js und npm
- Google Chrome muss auf dem System installiert sein

MultiFile verwendet `playwright-core` mit `channel: 'chrome'`. Es werden keine Chromium- oder Browser-Binärdateien von Playwright mitgeliefert oder heruntergeladen; die Automatisierung nutzt bewusst das vorhandene Google Chrome.

## Installation und Entwicklung

```powershell
npm install
npm run dev
```

Der Entwicklungsmodus startet Electron über `electron-vite` mit Hot-Reloading für den Renderer.

## Build und Installer

```powershell
npm run build
npm run dist
```

- `npm run build` erzeugt den Production-Build im Ordner `out/`.
- `npm run dist` erzeugt zusätzlich die Windows-Pakete im Ordner `dist-installer/`.
- Konfiguriert sind ein NSIS-Installer und eine portable Windows-Version.

Für einen schnellen Paketierungstest ohne Installer kann außerdem verwendet werden:

```powershell
npm run build
npx electron-builder --win dir
```

Das entpackte Testpaket liegt dann unter `dist-installer/win-unpacked/`.

## Typprüfung

```powershell
npm run typecheck
```

Alternativ direkt:

```powershell
npx tsc --noEmit -p tsconfig.json
```

## Ordnerstruktur

```text
src/
  main/       Electron-Main-Prozess, IPC-API, JSON-Storage, Browser-Automatisierung
  preload/    Typisierte Bridge zwischen Renderer und Main-Prozess
  renderer/   React-Oberfläche
  shared/     Gemeinsame TypeScript-Typen und API-Verträge
out/          Build-Ausgabe von electron-vite (nicht im Repository)
resources/    Build-Ressourcen wie Icons
```

## Datenspeicherort

Die App speichert ihre Daten lokal im Electron-`userData`-Verzeichnis, unter Windows typischerweise:

```text
%APPDATA%/multifile
```

Dort liegen unter anderem:

- `data/sites.json` – konfigurierte Webseiten und Flows
- `data/datasets.json` – Metadaten der Datensätze
- `data/runs.json` – Verlauf der Veröffentlichungsläufe
- `datasets/<id>/` – importierte Bilder und Dateien eines Datensatzes
- `profiles/<siteId>/` – persistente Chrome-Browserprofile pro Webseite

## Paketierungshinweis

`playwright-core` wird beim Packen bewusst aus dem ASAR-Archiv entpackt (`asarUnpack` in `electron-builder.yml`). Electron-ASAR und die Dateistruktur bzw. dynamischen Zugriffe von Playwright vertragen sich sonst nicht zuverlässig.

## Bekanntes Windows-Problem bei electron-builder

Falls der erste Build beim Entpacken der `winCodeSign`-Werkzeuge mit einem Fehler wie `Cannot create symbolic link ... libcrypto.dylib` abbricht, liegt das an einem bekannten 7-Zip/Symlink-Problem von electron-builder unter Windows – nicht an MultiFile. Lösungsmöglichkeiten:

- Windows-Entwicklermodus aktivieren und den Build erneut starten, oder
- das Terminal bzw. die IDE einmal mit Administratorrechten starten und den Build erneut ausführen, oder
- das `winCodeSign-2.6.0`-Paket mit aktuellem 7-Zip einmal manuell nach `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` entpacken.
