/**
 * Live-Test des echten Creality-Cloud-Ablaufs mit echten Daten.
 * WICHTIG: Bestätigt den finalen Submit NIE — stoppt davor (skip).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { runFlow, abortRun } from '../src/main/browser/flowRunner';
import { sessionManager } from '../src/main/browser/sessionManager';
import type { Dataset, Flow, Site } from '../src/shared/types';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
const sites: Site[] = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const datasets: Dataset[] = JSON.parse(fs.readFileSync(path.join(base, 'data', 'datasets.json'), 'utf-8'));

const site = sites.find((s) => s.name.toLowerCase().includes('reality'))!;
const flow: Flow = site.flows[0];
const dataset = datasets[0];

console.log(`Site: ${site.name} | Flow: ${flow.name} (${flow.steps.length} Schritte)`);
console.log(`Eintrag: ${dataset.title} | Dateien: ${dataset.files.length}`);

const stepNames = ['navigate','upload','click','click','type','click','check','type','click','upload','click','upload','click','check','click','check','click'];

async function main() {
  const run = await runFlow(dataset, site.id, flow, {
    stepTimeoutMs: 15_000,
    autoSubmit: false,
  }, {
    onUpdate: (r) => {
      const last = r.log[r.log.length - 1];
      if (last) {
        const name = `${last.stepIndex + 1}:${last.stepType}`;
        console.log(`  [${last.status}] Schritt ${name} ${last.message ? '— ' + last.message.slice(0, 100) : ''} (${last.durationMs}ms)`);
      }
      if (r.status === 'waiting_user') {
        console.log('>>> WARTET VOR ABSENDEN — Test endet hier bewusst (nichts wird veröffentlicht)');
      }
    },
    requestInput: async () => 'test',
    waitForUserConfirm: async () => {
      console.log('>>> Submit-Bestätigung angefordert — überspringe bewusst (skip)');
      return 'skip';
    },
  }).catch((err) => {
    console.log('RUN-FEHLER:', err.message?.slice(0, 200));
    return null;
  });

  if (run) {
    console.log(`\nEndstatus: ${run.status}`);
  if (run.errorMessage) console.log('Run-Fehlermeldung:', run.errorMessage.slice(0, 300));
    const errors = run.log.filter((l) => l.status === 'error');
    if (errors.length) {
      console.log('Fehler:');
      errors.forEach((e) => console.log(`  Schritt ${e.stepIndex + 1} (${e.stepType}): ${e.message}`));
    } else {
      console.log('Alle ausgeführten Schritte ohne Fehler!');
    }
  }
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}

main();
