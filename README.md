<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="brand/wordmark-on-navy.png">
    <img src="brand/wordmark.png" alt="Dandelion wordmark" width="400">
  </picture>
</p>

<h3 align="center">Publish once. Spread everywhere.</h3>

Dandelion is a Windows and Linux desktop app for automated publishing to multiple websites — especially 3D-printing platforms, but also other sites with recurring upload or form-driven workflows.

The app stores login sessions per website and account, records click-and-type procedures as reusable flows, and later replays those flows automatically with saved entries. An entry can contain titles, descriptions, short descriptions, tags, images, 3D models, print files, and additional files.

<table>
  <tr>
    <td width="66%" valign="top">
      <p><strong>Why “Dandelion”?</strong></p>
      <p>The word comes from the French <em>dent-de-lion</em> — literally “lion's tooth”, like the serrated leaf shape of the dandelion. In German, the plant is even called <em>Löwenzahn</em>. And just like the seeds of a dandelion clock, Dandelion takes one carefully prepared post and spreads it to many destinations.</p>
    </td>
    <td width="34%" align="center">
      <img src="brand/mascot-leaping-4pods-card.png" alt="Dandelion mascot leaping with four seed pods" width="220">
    </td>
  </tr>
</table>

## Features

- Manage multiple target websites, each with its own base URL and login URL
- Multiple logins per site with separate, persistent Chrome profiles
- Record clicks, text input, key presses, file uploads, and navigations
- Element picker with multiple detection strategies so elements can still be found after smaller page changes
- Flow editor for ordered publishing workflows, including optional steps and API calls
- Forms and reusable entries with titles, descriptions, tags, images, 3D models, G-code, and other files
- Automated form filling and uploading through the installed Google Chrome browser
- Optional manual submit or user confirmation during a run
- Scheduled jobs, autostart on login, and headless operation for recurring workflows
- Local REST API and MCP server for automation by other tools
- Push notifications via Telegram, ntfy, Discord, or custom HTTP endpoints
- Export and import portable site/form definitions as `.dandelion.json`
- Run history with status, step logs, and detected result URLs
- User interface in 20 languages, with dark and light themes

<p align="center">
  <img src="brand/mascot-3pods-card.png" alt="Dandelion mascots spreading glowing seeds across three destinations" width="180">
</p>

## Screenshots

<table>
  <tr>
    <td width="33%" align="center">
      <a href="brand/screenshots/shot-dashboard.png"><img src="brand/screenshots/shot-dashboard.png" alt="Dandelion overview dashboard" width="270"></a>
      <br><sub>Overview</sub>
    </td>
    <td width="33%" align="center">
      <a href="brand/screenshots/shot-forms.png"><img src="brand/screenshots/shot-forms.png" alt="Dandelion form editor with fields and saved entries" width="270"></a>
      <br><sub>Forms &amp; entries</sub>
    </td>
    <td width="33%" align="center">
      <a href="brand/screenshots/shot-publish.png"><img src="brand/screenshots/shot-publish.png" alt="Dandelion publish assistant" width="270"></a>
      <br><sub>Publish</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <a href="brand/screenshots/shot-history.png"><img src="brand/screenshots/shot-history.png" alt="Dandelion run history" width="270"></a>
      <br><sub>History</sub>
    </td>
    <td width="33%" align="center">
      <a href="brand/screenshots/shot-help.png"><img src="brand/screenshots/shot-help.png" alt="Dandelion help view" width="270"></a>
      <br><sub>Help</sub>
    </td>
    <td width="33%" align="center">
    </td>
  </tr>
</table>

_All screenshots show demo data in the English dark theme — no real accounts or personal data._

## Requirements

- Windows or Linux (Debian/Ubuntu and compatible distributions)
- Node.js and npm
- Google Chrome installed on the system

Dandelion uses `playwright-core` with `channel: 'chrome'`. No Chromium or other browser binaries are bundled or downloaded by Playwright; automation deliberately uses the Google Chrome installation already present on the machine.

## Linux

Dandelion is published for Linux as an **AppImage** and a **deb package** (both x64). The deb installs like any other package (`sudo dpkg -i Dandelion-<version>-<arch>.deb`); the AppImage just needs the executable bit (`chmod +x`) and can be run directly.

Platform notes:

- **Google Chrome is required on Linux as well.** `channel: 'chrome'` looks for the real Google Chrome binary (`google-chrome`); Chromium or other browsers are not used. Install it from Google's official repository if your distribution does not ship it.
- User data lives in `~/.config/Dandelion` (Electron `userData`), completely separate from any Windows installation.
- Autostart ("start on login") is implemented through the XDG autostart specification: the toggle in the settings writes or removes `~/.config/autostart/dandelion.desktop`. For AppImage installations the desktop entry points at the AppImage file itself.
- The migration of legacy `%APPDATA%` data is a Windows-only concern and a clean no-op on Linux — there is simply nothing to migrate.
- System tray support depends on the desktop environment. On desktops without a working tray (for example GNOME without an AppIndicator extension) Dandelion degrades gracefully: closing the window quits the app normally instead of hiding it without a way to bring it back.
- On minimal or very locked-down systems Electron may need `--no-sandbox` if kernel user namespaces are unavailable.

## Installation and development

```powershell
npm install
npm run dev
```

The development mode starts Electron through `electron-vite` with hot reloading for the renderer.

## Build and installer

```powershell
npm run build
npm run dist
```

- `npm run build` creates the production build in `out/`.
- `npm run dist` additionally creates the platform packages in `dist-installer/`.
- On Windows the configured outputs are an NSIS installer (`Dandelion-Setup-<version>.exe`) and a portable build (`Dandelion-Portable-<version>.exe`); on Linux an AppImage and a deb package are created.

For a quick packaging test without building an installer:

```powershell
npm run build
npx electron-builder --win dir
```

The unpacked test package is then available in `dist-installer/win-unpacked/`.

## Type and i18n checks

```powershell
npm run typecheck
node scripts/check-i18n.js
```

Or invoke TypeScript directly:

```powershell
npx tsc --noEmit -p tsconfig.json
```

## Project structure

```text
src/
  main/       Electron main process, IPC API, JSON storage, browser automation
  preload/    Typed bridge between renderer and main process
  renderer/   React interface, including bundled brand assets
  shared/     Shared TypeScript types and API contracts
brand/        Curated Dandelion brand assets and icon sources
resources/    Build resources such as installer, window, and tray icons
out/          electron-vite build output (not committed)
```

## Data location and migration

Dandelion stores its data locally in Electron's `userData` directory, typically at:

```text
%APPDATA%/Dandelion
```

Important files and folders include:

- `data/sites.json` — configured websites and flows
- `data/datasets.json` — entry metadata
- `data/runs.json` — publishing run history
- `datasets/<id>/` — imported images and files belonging to an entry
- `profiles/<siteId>/` — persistent Chrome browser profiles per website/login
- `languages/` — imported custom language packs

On the first start after the rebrand, Dandelion automatically copies existing data from `%APPDATA%/MultiPublish`; if that data is missing or empty, it falls back to the even older `%APPDATA%/multifile`. The copy includes browser profiles with their login sessions. The old directories are left unchanged.

## Packaging note

`playwright-core` is deliberately unpacked from the ASAR archive during packaging (`asarUnpack` in `electron-builder.yml`). Electron ASAR, Playwright's file layout, and its dynamic file access do not otherwise work together reliably.

## Known Windows issue in electron-builder

If the first build fails while extracting the `winCodeSign` tools with an error such as `Cannot create symbolic link ... libcrypto.dylib`, this is a known 7-Zip/symlink issue in electron-builder on Windows — not a Dandelion problem. Possible fixes:

- enable Windows Developer Mode and run the build again, or
- start the terminal/IDE once with administrator rights and rerun the build, or
- manually extract the `winCodeSign-2.6.0` package with a current 7-Zip version into `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`.

## German documentation

A detailed German user guide is available in [ANLEITUNG.md](ANLEITUNG.md).
