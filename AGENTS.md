# AGENTS.md – Hinweise für KI-Agenten

## Projektüberblick

MultiFile ist eine Windows-Desktop-App auf Basis von Electron, electron-vite, React und TypeScript. Die App automatisiert Veröffentlichungsabläufe auf Webseiten, vor allem für 3D-Druck-Plattformen.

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

Unter Windows liegt `userData` typischerweise unter `%APPDATA%/multifile`.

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

## Konventionen

- UI-Texte sind auf Deutsch zu schreiben.
- TypeScript bleibt strikt; keine untypisierten `any`-Lösungen, wenn ein sauberer Typ möglich ist.
- Gemeinsame UI-Komponenten aus `src/renderer/src/components.tsx` wiederverwenden, statt parallel eigene Bausteine einzuführen.
- Datenmodelle und API-Verträge zuerst in `src/shared/types.ts` prüfen bzw. erweitern.
- Keine neuen Dependencies ohne Absprache hinzufügen.
- `package.json` nicht eigenmächtig umbauen; Build-Skripte und Dependency-Versionen sind abgestimmt.
- Bei Änderungen an der Browser-Automatisierung beachten: persistente Profile und `playwright-core` sind zentrale Bestandteile der App.
- Bei Packaging-Änderungen beachten: `playwright-core` muss per `asarUnpack` aus dem ASAR-Archiv entpackt werden.
