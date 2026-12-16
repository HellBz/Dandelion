/**
 * Multi-Login-End-to-End-Test gegen die lokale Replik.
 * Nachweis:
 *  - zwei benannte Logins auf derselben Site besitzen getrennte Chrome-Profile
 *  - beide Profile halten unterschiedliche Session-Cookies/Nutzer
 *  - allLogins erzeugt genau zwei serielle Runs mit eigenem Login und Ergebnis-URL
 *
 * Bauen:
 *   npx esbuild scripts/test-multi-login.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-multi-login.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-multi-login.js
 */
import { startReplicaServer } from './replica/server';
import { sessionManager } from '../src/main/browser/sessionManager';
import { newId, storage } from '../src/main/storage';
import { saveSettings, loadSettings } from '../src/main/server/settings';
import '../src/main/api';
import { startPublish } from '../src/main/server/publishService';
import type { Dataset, Flow, PublishRun, Site, Step } from '../src/shared/types';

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

function buildFlow(startUrl: string): Flow {
  const now = new Date().toISOString();
  const steps: Step[] = [
    {
      id: 'type-title',
      type: 'type',
      clearFirst: true,
      target: { strategies: [{ kind: 'css', value: '#title', score: 90 }], tagName: 'INPUT' },
      source: { kind: 'datasetField', field: 'title' },
    },
    {
      id: 'save',
      type: 'click',
      isSubmit: true,
      target: { strategies: [{ kind: 'css', value: '#save', score: 90 }], tagName: 'BUTTON' },
    },
  ];
  return { id: newId(), name: 'Multi-Login-Testablauf', startUrl, steps, autoSubmit: true, createdAt: now, updatedAt: now };
}

async function main(): Promise<void> {
  console.log('=== MultiFile Multi-Login-Test ===\n');
  saveSettings({ ...loadSettings(), headless: true });
  const replica = await startReplicaServer(0);
  const now = new Date().toISOString();
  const flow = buildFlow(`${replica.url}/multi-login-test`);
  const site: Site = {
    id: newId(),
    name: 'Replik Multi-Login',
    baseUrl: replica.url,
    loginUrl: `${replica.url}/whoami`,
    createdAt: now,
    flows: [flow],
  };
  storage.saveSite(site);
  const alice = storage.ensureDefaultLogin(site.id)!;
  alice.name = 'Alice';
  storage.saveLogin(alice);
  const bob = storage.saveLogin({ id: newId(), siteId: site.id, name: 'Bob', createdAt: now, isDefault: false });

  const dataset: Dataset = {
    id: newId(),
    title: 'Multi-Login Nachweis',
    description: '',
    tags: [],
    files: [],
    customFields: {},
    createdAt: now,
    updatedAt: now,
  };
  storage.saveDataset(dataset);

  try {
    console.log('--- Getrennte Browser-Sessions ---');
    const profileAlice = storage.loginProfileDir(alice);
    const profileBob = storage.loginProfileDir(bob);
    expect(profileAlice !== profileBob, 'Alice und Bob nutzen unterschiedliche Profil-Verzeichnisse');

    const pageAlice = await sessionManager.newPage(site.id, alice.id);
    await pageAlice.goto(`${replica.url}/api/login?user=alice`, { waitUntil: 'domcontentloaded' });
    await pageAlice.waitForSelector('#whoami-user', { timeout: 5000 });
    const whoAlice = await pageAlice.locator('#whoami-user').textContent();

    const pageBob = await sessionManager.newPage(site.id, bob.id);
    await pageBob.goto(`${replica.url}/api/login?user=bob`, { waitUntil: 'domcontentloaded' });
    await pageBob.waitForSelector('#whoami-user', { timeout: 5000 });
    const whoBob = await pageBob.locator('#whoami-user').textContent();

    expect(whoAlice?.trim() === 'alice', `Alice-Profil ist als alice angemeldet (war: ${whoAlice})`);
    expect(whoBob?.trim() === 'bob', `Bob-Profil ist als bob angemeldet (war: ${whoBob})`);

    // Gegenprobe: Bobs Kontext darf Alice nicht übernehmen, Alice nicht Bob.
    await pageAlice.goto(`${replica.url}/whoami`, { waitUntil: 'domcontentloaded' });
    await pageBob.goto(`${replica.url}/whoami`, { waitUntil: 'domcontentloaded' });
    expect(((await pageAlice.locator('#whoami-user').textContent()) ?? '').trim() === 'alice', 'Alice-Session bleibt nach erneutem Laden alice');
    expect(((await pageBob.locator('#whoami-user').textContent()) ?? '').trim() === 'bob', 'Bob-Session bleibt nach erneutem Laden bob');

    console.log('\n--- allLogins-Veröffentlichung ---');
    const planned = startPublish(dataset.id, [site.id], undefined, { allLogins: true });
    expect(planned.planned.length === 2, `allLogins plant zwei Läufe (war: ${planned.planned.length})`);
    expect(new Set(planned.planned.map((item) => item.loginId)).size === 2, 'Die beiden geplanten Läufe nutzen unterschiedliche Logins');

    const deadline = Date.now() + 60_000;
    let relevant: PublishRun[] = [];
    while (Date.now() < deadline) {
      relevant = storage.listRuns().filter((run) => run.datasetId === dataset.id && run.siteId === site.id);
      if (relevant.length >= 2 && relevant.every((run) => run.status !== 'running' && run.status !== 'pending' && run.status !== 'waiting_user')) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    expect(relevant.length >= 2, `zwei Runs erscheinen in der Historie (war: ${relevant.length})`);
    const byLogin = new Map(relevant.map((run) => [run.loginId, run]));
    const runAlice = byLogin.get(alice.id);
    const runBob = byLogin.get(bob.id);
    expect(!!runAlice && !!runBob, 'jeder Login hat einen eigenen Run-Datensatz');
    expect(runAlice?.status === 'success', `Alice-Run erfolgreich (war: ${runAlice?.status}${runAlice?.errorMessage ? ', ' + runAlice.errorMessage : ''})`);
    expect(runBob?.status === 'success', `Bob-Run erfolgreich (war: ${runBob?.status}${runBob?.errorMessage ? ', ' + runBob.errorMessage : ''})`);
    expect((runAlice?.resultUrl ?? '').includes('/published/alice/'), `Alice-Ergebnis-URL enthält alice (${runAlice?.resultUrl ?? '-'})`);
    expect((runBob?.resultUrl ?? '').includes('/published/bob/'), `Bob-Ergebnis-URL enthält bob (${runBob?.resultUrl ?? '-'})`);
    expect(runAlice?.loginName === 'Alice' && runBob?.loginName === 'Bob', 'Runs speichern den Login-Namen');
    expect(storage.listRuns().filter((run) => run.datasetId === dataset.id).length === 2, 'allLogins erzeugt genau zwei Runs');
  } finally {
    await sessionManager.closeAll().catch(() => undefined);
    await replica.close();
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Test abgestürzt:', err);
  process.exit(1);
});
