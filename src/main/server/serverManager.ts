import type { AppSettings, ServerStatus } from '@shared/types';
import { ApiServer } from './apiServer';
import { McpServer } from './mcpServer';
import { loadSettings, onSettingsChanged } from './settings';

/**
 * Lebenszyklus der beiden lokalen Server (REST-API + MCP):
 * startet/stoppt sie beim App-Start und wendet Änderungen aus den
 * Einstellungen live an — ohne App-Neustart.
 *
 * Regeln:
 *  - deaktiviert                       → Server stoppen
 *  - aktiviert, läuft nicht            → Server starten
 *  - aktiviert, läuft auf altem Port   → Server neu starten
 *  - Schlüssel-Änderung                → kein Neustart nötig (wird pro Request gelesen)
 *
 * Startfehler (z. B. belegter Port) werden nicht weitergeworfen, sondern
 * im ServerStatus sichtbar gemacht — die App muss deshalb nie abstürzen.
 */

interface ManagedServer {
  running: boolean;
  port: number | null;
  error: string | undefined;
  start(port: number): Promise<void>;
  stop(): Promise<void>;
}

const apiServer = new ApiServer();
const mcpServer = new McpServer();

/** Laufende Portwechsel nicht parallel ausführen — Änderungen reihen sich ein */
let applyChain: Promise<void> = Promise.resolve();

async function applyOne(server: ManagedServer, enabled: boolean, port: number, label: string): Promise<void> {
  try {
    if (!enabled) {
      if (server.running) await server.stop();
      return;
    }
    if (server.running && server.port === port) return; // nichts zu tun
    await server.start(port); // start() stoppt intern einen evtl. laufenden Vorgänger
  } catch (err) {
    // Fehler steckt bereits in server.error — hier nur protokollieren
    console.error(`${label} konnte nicht gestartet werden:`, err instanceof Error ? err.message : err);
  }
}

export function applyServerSettings(settings: AppSettings): Promise<void> {
  applyChain = applyChain.then(async () => {
    await applyOne(apiServer, settings.apiEnabled, settings.apiPort, 'API-Server');
    await applyOne(mcpServer, settings.mcpEnabled, settings.mcpPort, 'MCP-Server');
  });
  return applyChain;
}

/** Einmalig beim App-Start aufrufen: aktuelle Einstellungen anwenden + auf Änderungen hören */
export function initServerManager(): void {
  onSettingsChanged((settings) => {
    void applyServerSettings(settings);
  });
  void applyServerSettings(loadSettings());
}

/** Beim App-Ende aufrufen */
export async function shutdownServers(): Promise<void> {
  await apiServer.stop().catch(() => undefined);
  await mcpServer.stop().catch(() => undefined);
}

export function getServerStatus(): ServerStatus {
  const settings = loadSettings();
  return {
    api: {
      running: apiServer.running,
      port: apiServer.port ?? settings.apiPort,
      error: apiServer.error,
    },
    mcp: {
      running: mcpServer.running,
      port: mcpServer.port ?? settings.mcpPort,
      error: mcpServer.error,
    },
  };
}
