# Dandelion

**Publish once. Spread everywhere.**

Dandelion ist eine Windows-Desktop-App zum automatisierten Veröffentlichen auf mehreren Webseiten – insbesondere auf 3D-Druck-Plattformen, grundsätzlich aber auch auf anderen Websites mit wiederkehrenden Upload- oder Formularabläufen.

Der Name ist bewusst ein Wortspiel: „Dandelion“ geht auf französisch *dent-de-lion* zurück — wörtlich „Zahn des Löwen“, im Deutschen die Pflanze „Löwenzahn“. Wie die Samen einer Pusteblume verteilt Dandelion einen einmal vorbereiteten Beitrag auf viele Zielseiten.

Die App speichert Login-Sessions pro Webseite und Konto, zeichnet Klick- und Eingabeabläufe als wiederverwendbare Flows auf und spielt diese später mit gespeicherten Einträgen automatisch ab. Ein Eintrag kann Titel, Beschreibung, Kurzbeschreibung, Tags, Bilder, 3D-Modelle, Druckdateien und weitere Dateien enthalten.

## Features

- Verwaltung mehrerer Ziel-Webseiten mit eigener Basis- und Login-URL
- Mehrere Logins pro Seite mit getrennten, persistenten Chrome-Profilen
- Aufzeichnung von Klicks, Eingaben, Tastendrücken, Datei-Uploads und Navigationen
- Element-Picker mit mehreren Erkennungsstrategien, damit Elemente auch bei kleineren Seitenänderungen wiedergefunden werden können
- Flow-Editor für geordnete Veröffentlichungsabläufe inklusive optionaler Schritte und API-Aufrufen
- Formulare und wiederverwendbare Einträge mit Titel, Beschreibungen, Tags, Bildern, 3D-Modellen, G-Code und sonstigen Dateien
- Automatisiertes Ausfüllen und Hochladen über das installierte Google Chrome
- Optionaler manueller Submit bzw. optionale Benutzerbestätigung während eines Laufs
- Zeitplan-Jobs, Windows-Autostart und Headless-Betrieb für wiederkehrende Abläufe
- Lokale REST-API und MCP-Server für Automatisierung durch andere Werkzeuge
- Push-Benachrichtigungen über Telegram, ntfy, Discord oder eigene HTTP-Endpunkte
- Export und Import portabler Seiten-/Formulardefinitionen als `.dandelion.json`
- Verlauf mit Status, Schritt-Logs und erkannten Ergebnis-URLs
- Oberfläche in 20 Sprachen, dunkles und helles Theme

## Voraussetzungen

- Node.js und npm
- Google Chrome muss auf dem System installiert sein

Dandelion verwendet `playwright-core` mit `channel: 'chrome'`. Es werden keine Chromium- oder Browser-Binärdateien von Playwright mitgeliefert oder heruntergeladen; die Automatisierung nutzt bewusst das vorhandene Google Chrome.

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
- Konfiguriert sind ein NSIS-Installer (`Dandelion-Setup-<version>.exe`) und eine portable Windows-Version (`Dandelion-Portable-<version>.exe`).

Für einen schnellen Paketierungstest ohne Installer kann außerdem verwendet werden:

```powershell
npm run build
npx electron-builder --win dir
```

Das entpackte Testpaket liegt dann unter `dist-installer/win-unpacked/`.

## Typprüfung und i18n-Prüfung

```powershell
npm run typecheck
node scripts/check-i18n.js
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
  renderer/   React-Oberfläche inklusive eingebundener Brand-Assets
  shared/     Gemeinsame TypeScript-Typen und API-Verträge
brand/        Kuratierte Dandelion-Markenassets und Icon-Quellen
resources/    Build-Ressourcen wie Installer-, Fenster- und Tray-Icons
out/          Build-Ausgabe von electron-vite (nicht im Repository)
```

## Datenspeicherort und Migration

Die App speichert ihre Daten lokal im Electron-`userData`-Verzeichnis, unter Windows typischerweise:

```text
%APPDATA%/Dandelion
```

Dort liegen unter anderem:

- `data/sites.json` – konfigurierte Webseiten und Flows
- `data/datasets.json` – Metadaten der Einträge
- `data/runs.json` – Verlauf der Veröffentlichungsläufe
- `datasets/<id>/` – importierte Bilder und Dateien eines Eintrags
- `profiles/<siteId>/` – persistente Chrome-Browserprofile pro Webseite/Login
- `languages/` – importierte eigene Sprachpakete

Beim ersten Start nach dem Rebranding kopiert Dandelion vorhandene Bestandsdaten automatisch aus `%APPDATA%/MultiPublish`; falls dieser Bestand fehlt oder leer ist, aus dem noch älteren `%APPDATA%/multifile`. Die Kopie enthält auch die Browser-Profile mit den Login-Sessions. Die alten Verzeichnisse bleiben unverändert erhalten.

## Paketierungshinweis

`playwright-core` wird beim Packen bewusst aus dem ASAR-Archiv entpackt (`asarUnpack` in `electron-builder.yml`). Electron-ASAR und die Dateistruktur bzw. dynamischen Zugriffe von Playwright vertragen sich sonst nicht zuverlässig.

## Bekanntes Windows-Problem bei electron-builder

Falls der erste Build beim Entpacken der `winCodeSign`-Werkzeuge mit einem Fehler wie `Cannot create symbolic link ... libcrypto.dylib` abbricht, liegt das an einem bekannten 7-Zip/Symlink-Problem von electron-builder unter Windows – nicht an Dandelion. Lösungsmöglichkeiten:

- Windows-Entwicklermodus aktivieren und den Build erneut starten, oder
- das Terminal bzw. die IDE einmal mit Administratorrechten starten und den Build erneut ausführen, oder
- das `winCodeSign-2.6.0`-Paket mit aktuellem 7-Zip einmal manuell nach `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` entpacken.
