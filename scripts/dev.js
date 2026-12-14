/**
 * Dev-Launcher: Entfernt ELECTRON_RUN_AS_NODE aus der Umgebung,
 * bevor electron-vite startet. (Manche Entwicklungsumgebungen setzen
 * diese Variable global – Electron würde sonst als reines Node starten
 * und require('electron') liefert nur einen Pfad-String.)
 */
delete process.env.ELECTRON_RUN_AS_NODE;

const { spawn } = require('child_process');
const path = require('path');

const bin = path.join(__dirname, '..', 'node_modules', '.bin', 'electron-vite');
const child = spawn(
  process.platform === 'win32' ? bin + '.cmd' : bin,
  ['dev'],
  { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' },
);
child.on('exit', (code) => process.exit(code ?? 0));
