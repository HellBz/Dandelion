/** Test: Migration vergibt Standard-Formular für alte Datensätze ohne formId */
import { storage } from '../src/main/storage';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const dir = path.join(os.tmpdir(), 'mf-test-userdata', 'data');
fs.mkdirSync(dir, { recursive: true });
if (!fs.existsSync(path.join(dir, 'datasets.json'))) {
  fs.writeFileSync(path.join(dir, 'datasets.json'), JSON.stringify([{
    id: 'test-1', title: 'Alter Datensatz', description: '', tags: [], files: [], customFields: {},
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }]));
}

const forms = storage.listForms();
const datasets = storage.listDatasets();
console.log('Formulare nach Migration:', forms.length, forms[0]?.name);
console.log('Felder im Standard-Formular:', forms[0]?.fields.length);
console.log('Datensatz hat formId:', datasets[0]?.formId === forms[0]?.id ? 'JA (passt zum Formular)' : 'NEIN/FEHLER');
console.log(forms.length === 1 && datasets[0]?.formId === forms[0]?.id ? 'MIGRATION BESTANDEN' : 'MIGRATION FEHLGESCHLAGEN');
