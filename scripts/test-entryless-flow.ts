/**
 * End-to-End-Test eintragsloser Flow-Läufe gegen die lokale Replik.
 *
 * Nachweis:
 *  1. reiner Klick-Ablauf ohne Eintrag läuft erfolgreich end-to-end
 *  2. datasetabhängige type-/upload-Schritte brechen ohne Eintrag kontrolliert
 *     mit einer klaren Fehlermeldung ab (kein Crash, kein unverständlicher Timeout)
 *  3. derselbe Ablauf mit Eintrag bleibt unverändert erfolgreich
 *
 * Bauen:
 *   npx esbuild scripts/test-entryless-flow.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-entryless-flow.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-entryless-flow.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { startReplicaServer } from './replica/server';
import type { Dataset, Flow, PublishRun, Step } from '../src/shared/types';
import type * as FlowRunnerModule from '../src/main/browser/flowRunner';
import type { RunCallbacks } from '../src/main/browser/flowRunner';
import type * as SessionModule from '../src/main/browser/sessionManager';
import type * as SettingsModule from '../src/main/server/settings';

let passed = 0;
let failed = 0;
function expect(condition: boolean, name: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

function target(css: string, tagName?: string): Step['target'] {
  return { strategies: [{ kind: 'css', value: css, score: 90 }], tagName };
}

function clickOnlyFlow(startUrl: string): Flow {
  const now = new Date().toISOString();
  return {
    id: 'entryless-click-flow',
    name: 'Eintragsloser Klick-Check-in',
    startUrl,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now,
    steps: [{ id: 'save', type: 'click', isSubmit: true, target: target('#save', 'BUTTON') }],
  };
}

function datasetTypeFlow(startUrl: string): Flow {
  const now = new Date().toISOString();
  return {
    id: 'dataset-type-flow',
    name: 'Titel aus Eintrag',
    startUrl,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now,
    steps: [
      {
        id: 'type-title',
        type: 'type',
        clearFirst: true,
        target: target('#title', 'INPUT'),
        source: { kind: 'datasetField', field: 'title' },
      },
      { id: 'save', type: 'click', isSubmit: true, target: target('#save', 'BUTTON') },
    ],
  };
}

function uploadFlow(startUrl: string): Flow {
  const now = new Date().toISOString();
  return {
    id: 'dataset-upload-flow',
    name: 'Datei aus Eintrag',
    startUrl,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now,
    steps: [
      {
        id: 'upload-file',
        type: 'upload',
        target: target('#file-input', 'INPUT'),
        source: { kind: 'datasetFiles' },
      },
    ],
  };
}

function callbacks(events: PublishRun[]): RunCallbacks {
  return {
    onUpdate: (run) => events.push({ ...run, log: [...run.log] }),
    requestInput: async () => '',
    waitForUserConfirm: async () => 'click',
  };
}

async function main(): Promise<void> {
  console.log('=== Eintragslose Flow-Läufe gegen die Replik ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-entryless-flow-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');

  // Erst nach dem Env-Wert laden: Storage/Profile hängen davon ab.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { saveSettings, loadSettings } = require('../src/main/server/settings') as typeof SettingsModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sessionManager } = require('../src/main/browser/sessionManager') as typeof SessionModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { runFlow } = require('../src/main/browser/flowRunner') as typeof FlowRunnerModule;

  saveSettings({ ...loadSettings(), headless: true });
  const replica = await startReplicaServer(0);
  const startUrl = `${replica.url}/multi-login-test`;
  const siteId = 'entryless-replica-site';

  try {
    console.log('--- 1. Reiner Klick-Ablauf ohne Eintrag ---');
    const clickUpdates: PublishRun[] = [];
    const clickRun = await runFlow(null, siteId, clickOnlyFlow(startUrl), { autoSubmit: true, keepOpen: false }, callbacks(clickUpdates));
    expect(clickRun.status === 'success', `reiner Klick-Lauf erfolgreich (${clickRun.errorMessage ?? clickRun.status})`);
    expect(clickRun.datasetId === undefined && clickRun.datasetTitle === undefined, 'Lauf bleibt ausdrücklich eintragslos');
    expect(decodeURIComponent(clickRun.resultUrl ?? '').includes('/published/anonymous/ohne-titel'), `Ergebnis-URL erreicht (${clickRun.resultUrl ?? '-'})`);
    expect(clickUpdates.some((run) => run.id === clickRun.id && run.status === 'running'), 'frühes Live-Update mit running-Status wurde gesendet');

    console.log('\n--- 2a. type-Schritt mit Eintragsfeld ohne Eintrag ---');
    const typeUpdates: PublishRun[] = [];
    const typeRun = await runFlow(null, siteId, datasetTypeFlow(startUrl), { autoSubmit: true, keepOpen: false }, callbacks(typeUpdates));
    expect(typeRun.status === 'error', `type-Lauf endet kontrolliert als Fehler (${typeRun.status})`);
    expect(typeRun.errorStepIndex === 0, `Fehler liegt im ersten Schritt (war: ${typeRun.errorStepIndex ?? '-'})`);
    expect((typeRun.errorMessage ?? '').includes('braucht einen Eintrag'), `klare Fehlermeldung (${typeRun.errorMessage ?? '-'})`);
    expect(typeRun.log[0]?.status === 'error' && (typeRun.log[0]?.message ?? '').includes('braucht einen Eintrag'), 'Fehlermeldung steht auch im Schritt-Log');

    console.log('\n--- 2b. upload-Schritt mit Eintragsdateien ohne Eintrag ---');
    const uploadRun = await runFlow(null, siteId, uploadFlow(startUrl), { autoSubmit: true, keepOpen: false }, callbacks([]));
    expect(uploadRun.status === 'error', `upload-Lauf endet kontrolliert als Fehler (${uploadRun.status})`);
    expect((uploadRun.errorMessage ?? '').includes('braucht einen Eintrag'), `klare Upload-Fehlermeldung (${uploadRun.errorMessage ?? '-'})`);

    console.log('\n--- 3. Derselbe type-Ablauf mit Eintrag bleibt erfolgreich ---');
    const now = new Date().toISOString();
    const dataset: Dataset = {
      id: 'entryless-test-dataset',
      title: 'Titel mit Eintrag',
      description: '',
      shortDescription: '',
      tags: [],
      files: [],
      customFields: {},
      createdAt: now,
      updatedAt: now,
    };
    const datasetRun = await runFlow(dataset, siteId, datasetTypeFlow(startUrl), { autoSubmit: true, keepOpen: false }, callbacks([]));
    expect(datasetRun.status === 'success', `Run mit Eintrag erfolgreich (${datasetRun.errorMessage ?? datasetRun.status})`);
    expect(datasetRun.datasetId === dataset.id && datasetRun.datasetTitle === dataset.title, 'Eintrag bleibt im Lauf vollständig referenziert');
    expect(decodeURIComponent(datasetRun.resultUrl ?? '').includes('/published/anonymous/Titel mit Eintrag'), `Eintragstitel wurde übertragen (${datasetRun.resultUrl ?? '-'})`);
  } finally {
    await sessionManager.closeAll().catch(() => undefined);
    await replica.close();
    // Windows gibt einzelne Chrome-Crashpad-Dateien manchmal erst kurz nach
    // closeAll() frei. Die Aufräumarbeit darf einen grünen Engine-Test nicht
    // künstlich scheitern lassen; daher kurz nachziehen und notfalls Reste im
    // Temp-Verzeichnis liegen lassen.
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        fs.rmSync(root, { recursive: true, force: true });
        break;
      } catch (err) {
        if (attempt === 7) console.warn(`  [warn] Temp-Profilrest konnte nicht gelöscht werden: ${err instanceof Error ? err.message : err}`);
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Eintragsloser Flow-Test abgestürzt:', err);
  process.exit(1);
});
