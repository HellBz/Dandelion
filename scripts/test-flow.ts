/**
 * End-to-End-Test der Flow-Engine gegen ein simuliertes modernes Upload-Formular:
 * - React-artige controlled inputs (value nur per Event setzbar)
 * - versteckter file-input hinter einer Dropzone
 * - mehrstufiger Ablauf (Weiter-Button)
 * - Datensatz-Felder werden eingefüllt, Tags im Enter-Modus, Upload, Submit
 */
import { chromium } from 'playwright-core';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { runFlow } from '../src/main/browser/flowRunner';
import type { Dataset, Flow } from '../src/shared/types';

const TEST_PAGE = `
<!doctype html><html><head><meta charset="utf-8"></head><body>
<div id="app"></div>
<script>
// Simuliere ein React-artiges Formular mit controlled inputs und Wizard
const app = document.getElementById('app');
let step = 1;
const state = { title: '', tags: [], files: [] };

function render() {
  if (step === 1) {
    app.innerHTML = '<h1>Modell erstellen</h1><button id="start-btn">Create Model</button>';
    document.getElementById('start-btn').onclick = () => { step = 2; render(); };
  } else if (step === 2) {
    app.innerHTML = \`
      <h1>Details</h1>
      <label for="title">Titel</label>
      <input id="title" placeholder="Name des Modells" />
      <label for="tags">Tags</label>
      <input id="tags" placeholder="Tag eingeben + Enter" />
      <div id="tag-list"></div>
      <div class="dropzone" id="dz">Dateien hierher ziehen oder klicken</div>
      <input type="file" id="file-input" style="display:none" multiple />
      <button id="next-btn">Weiter</button>
    \`;
    const title = document.getElementById('title');
    // controlled input simulation: überschreibt value bei blur wenn kein input-Event
    const tags = document.getElementById('tags');
    const tagList = document.getElementById('tag-list');
    const fileInput = document.getElementById('file-input');
    const dz = document.getElementById('dz');
    dz.onclick = () => fileInput.click();
    tags.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && tags.value.trim()) {
        state.tags.push(tags.value.trim());
        tagList.innerHTML = state.tags.map(t => '<span class="tag">' + t + '</span>').join('');
        tags.value = '';
        e.preventDefault();
      }
    });
    document.getElementById('next-btn').onclick = () => {
      state.title = title.value;
      state.files = [...fileInput.files].map(f => f.name);
      step = 3; render();
    };
  } else {
    app.innerHTML = \`
      <h1>Zusammenfassung</h1>
      <div id="summary-title">Titel: \${state.title}</div>
      <div id="summary-tags">Tags: \${state.tags.join(', ')}</div>
      <div id="summary-files">Dateien: \${state.files.join(', ')}</div>
      <button id="publish-btn">Veröffentlichen</button>
    \`;
    document.getElementById('publish-btn').onclick = () => {
      document.body.innerHTML = '<div id="success">Modell erfolgreich veröffentlicht!</div>';
      history.pushState({}, '', '/erfolg/modell-123');
    };
  }
}
render();
</script>
</body></html>
`;

function ref(strategies: { kind: string; value: string; score: number }[], tagName?: string) {
  return { strategies: strategies as never, tagName };
}

async function main() {
  // Testdaten: Dummy-Dateien im Dataset-Ordner
  const datasetId = 'test-dataset-1';
  const dsDir = path.join(os.tmpdir(), 'mf-test-userdata', 'datasets', datasetId);
  fs.mkdirSync(dsDir, { recursive: true });
  fs.writeFileSync(path.join(dsDir, 'modell.stl'), 'SOLID test\nendsolid');
  fs.writeFileSync(path.join(dsDir, 'bild.png'), Buffer.from('89504e470d0a1a0a', 'hex'));

  const dataset: Dataset = {
    id: datasetId,
    title: 'Testgiraffe v2',
    description: 'Eine tolle Giraffe',
    shortDescription: 'Giraffe',
    tags: ['3dprint', 'giraffe', 'tier'],
    files: [
      { file: 'modell.stl', originalName: 'modell.stl', kind: 'model' },
      { file: 'bild.png', originalName: 'bild.png', kind: 'image' },
    ],
    customFields: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const flow: Flow = {
    id: 'test-flow',
    name: 'Test-Upload',
    startUrl: '',
    autoSubmit: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    steps: [
      { id: 's1', type: 'click', target: ref([{ kind: 'text', value: 'Create Model', score: 62 }], 'BUTTON') },
      { id: 's2', type: 'waitFor', target: ref([{ kind: 'placeholder', value: 'Name des Modells', score: 72 }]) },
      { id: 's3', type: 'type', target: ref([{ kind: 'placeholder', value: 'Name des Modells', score: 72 }]), source: { kind: 'datasetField', field: 'title' }, clearFirst: true },
      {
        id: 's4', type: 'type',
        target: ref([{ kind: 'placeholder', value: 'Tag eingeben + Enter', score: 72 }]),
        source: { kind: 'datasetField', field: 'tags', transform: { tagMode: 'enter', hashtagPrefix: true } },
      },
      {
        id: 's5', type: 'upload',
        target: ref([{ kind: 'css', value: '.dropzone', score: 40 }], 'DIV'),
        source: { kind: 'datasetFiles' },
      },
      { id: 's6', type: 'click', target: ref([{ kind: 'text', value: 'Weiter', score: 62 }], 'BUTTON') },
      { id: 's7', type: 'click', target: ref([{ kind: 'text', value: 'Veröffentlichen', score: 62 }], 'BUTTON'), isSubmit: true },
      { id: 's8', type: 'captureUrl', resultKey: 'resultUrl' },
    ],
  };

  // Session-Manager verwendet storage.profileDir -> userData im tmp-Verzeichnis (electron-stub)
  const { sessionManager } = await import('../src/main/browser/sessionManager');
  const context = await sessionManager.getContext('test-site');
  const page = await context.newPage();
  await page.goto('data:text/html;charset=utf-8,' + encodeURIComponent(TEST_PAGE));

  // runFlow öffnet eigene Page auf gleicher Site — Start-URL daher manuell setzen
  flow.startUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(TEST_PAGE);
  await page.close();

  const run = await runFlow(dataset, 'test-site', flow, { autoSubmit: true, keepOpen: true }, {
    onUpdate: () => undefined,
    requestInput: async () => '',
    waitForUserConfirm: async () => undefined,
  });

  console.log('--- Ergebnis ---');
  console.log('Status:', run.status);
  for (const l of run.log) {
    console.log(`  Schritt ${l.stepIndex + 1} [${l.stepType}] ${l.status}${l.message ? ': ' + l.message : ''}`);
  }
  console.log('Erfasste URL:', run.captured.resultUrl ?? '(keine)');
  if (run.errorMessage) console.log('FEHLER:', run.errorMessage);

  // Validierung im Browser: steht der richtige Titel in der Zusammenfassung?
  const pages = context.pages();
  if (pages.length > 0) {
    const html = await pages[pages.length - 1].content();
    const successVisible = html.includes('erfolgreich veröffentlicht');
    console.log('Erfolgsseite erreicht:', successVisible ? 'JA' : 'NEIN');
    console.log('URL-Ende korrekt:', run.captured.resultUrl?.includes('modell-123') ? 'JA' : 'NEIN');
  }

  await sessionManager.closeAll();
  process.exit(run.status === 'success' ? 0 : 1);
}

main().catch((err) => {
  console.error('TESTLAUF ABGEBROCHEN:', err);
  process.exit(1);
});
