/** End-to-End: der echte Check-in-Flow durch die runFlow-Engine, eintragslos. */
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { runFlow } from '../src/main/browser/flowRunner';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];
const flow = site.flows[0];

async function main() {
  const name = process.env.PROBE_LOGIN ?? 'user5319665868';
  if (/hellbz|bella/i.test(name)) throw new Error('persoenliche logins tabu');
  const login = logins.find((l: any) => l.name === name);
  console.log(`teste flow „${flow.name}" mit login ${name}`);

  const run = await runFlow(null, site.id, flow, {
    autoSubmit: false,
    keepOpen: false,
    loginId: login.id,
    stepTimeoutMs: 12000,
  }, {
    onUpdate: () => undefined,
    requestInput: async () => '',
    waitForUserConfirm: async () => 'skip' as const,
  });

  console.log(`\nendstatus: ${run.status}`);
  for (const l of run.log) {
    console.log(`  [${l.status}] schritt ${l.stepIndex + 1} (${l.stepType}) ${l.message ?? ''} (${l.durationMs}ms)`);
  }
  if (run.errorMessage) console.log('fehler:', run.errorMessage.slice(0, 200));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(run.status === 'success' ? 0 : 1);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
