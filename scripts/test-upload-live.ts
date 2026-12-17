/** Live-Verifikation: 23-Schritte-Upload gegen echte Creality Cloud, userXXXX-Login.
 *  autoSubmit false — es wird NIEMALS final abgesendet. */
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { runFlow } from '../src/main/browser/flowRunner';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const data = (f: string) => JSON.parse(fs.readFileSync(path.join(base, 'data', f), 'utf-8'));
const logins = data('logins.json');
const sites = data('sites.json');
const datasets = data('datasets.json');
const site = sites[0];
const flow = site.flows.find((f: any) => f.name === 'Modell hochladen');
const dataset = datasets.find((d: any) => d.files?.length > 0);

async function main() {
  const name = process.env.PROBE_LOGIN ?? 'user3250256259';
  if (/hellbz|bella/i.test(name)) throw new Error('persoenliche logins tabu');
  const login = logins.find((l: any) => l.name === name);
  console.log(`upload-verifikation: ${flow.name} (${flow.steps.length} schritte) | eintrag: ${dataset.title} | login: ${name}`);

  let submitPauseReached = false;
  const run = await runFlow(dataset, site.id, flow, {
    autoSubmit: false,
    keepOpen: false,
    loginId: login.id,
    stepTimeoutMs: 15000,
  }, {
    onUpdate: () => undefined,
    requestInput: async () => '',
    waitForUserConfirm: async () => {
      submitPauseReached = true;
      console.log('>>> ABSENDE-PAUSE erreicht — wird sicher übersprungen, NICHTS wird veröffentlicht');
      return 'skip' as const;
    },
  });

  const errors = run.log.filter((l) => l.status === 'error');
  const skipped = run.log.filter((l) => l.status === 'skipped');
  console.log(`\nendstatus: ${run.status} | schritte ok: ${run.log.filter((l) => l.status === 'ok').length}/${run.log.length} | fehler: ${errors.length} | optional-skips: ${skipped.length}`);
  for (const l of run.log) {
    if (l.status !== 'ok') console.log(`  [${l.status}] ${l.stepIndex + 1} (${l.stepType}): ${(l.message ?? '').slice(0, 130)}`);
  }
  if (run.errorMessage) console.log('fehler:', run.errorMessage.slice(0, 200));
  console.log('absende-pause erreicht:', submitPauseReached);
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
