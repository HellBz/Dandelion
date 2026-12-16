import * as http from 'http';
import type { AddressInfo } from 'net';
import { storage } from '../storage';
import { loadSettings } from './settings';
import {
  PublishValidationError,
  getRunForApi,
  startPublish,
} from './publishService';

/**
 * Minimaler, aber protokollkonformer MCP-Server (Model Context Protocol)
 * über HTTP — ohne SDK, nur node:http und handgeschriebenes JSON-RPC 2.0.
 *
 * Implementiert den „Streamable HTTP"-Transport in seiner einfachsten Form:
 * Der Client sendet JSON-RPC-Nachrichten per POST an /mcp und bekommt direkt
 * JSON zurück (kein SSE — die Spezifikation erlaubt application/json als
 * Antwort für reine Anfrage/Antwort-Wechsel). GET auf /mcp wird mit 405
 * beantwortet, da keine serverseitigen Streams unterstützt werden.
 *
 * Methoden:
 *  - initialize              Protocol-Handshake inkl. Capabilities
 *  - ping                    leere Antwort (Keepalive)
 *  - tools/list              Liste der Werkzeuge mit inputSchema
 *  - tools/call              Werkzeug ausführen
 *  - notifications/*         werden quittiert (HTTP 202, keine Antwort)
 *
 * Werkzeuge:
 *  - publish_model(datasetId, siteIds[])   Veröffentlichung starten (seriell, asynchron)
 *  - list_sites()                          alle Seiten inkl. Ablauf-IDs
 *  - list_datasets()                       alle Einträge (IDs, Titel, Tags, Dateien)
 *  - get_run_status(runId)                 Status, Ergebnis-URL und Log-Ende eines Laufs
 *
 * Auth: wie die REST-API — Header `x-api-key: <Schlüssel>` oder alternativ
 * `Authorization: Bearer <Schlüssel>`. Der Schlüssel steht in der App unter
 * Einstellungen. Server bindet nur auf 127.0.0.1.
 *
 * ── Eintrag in einen MCP-Client (Beispiel Claude Desktop / claude_desktop_config) ──
 *   „mcpServers": {
 *     „multifile": {
 *       „type": „http" (bzw. „streamable-http", je nach Client),
 *       „url": „http://127.0.0.1:4174/mcp",
 *       „headers": { „x-api-key": „<Schlüssel aus den Einstellungen>" }
 *     }
 *   }
 * Für Clients ohne Header-Support bleibt die REST-API (Port 4173) die Alternative.
 */

const PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'];
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

// ---------------------------------------------------------------------------
// JSON-RPC 2.0 Typen
// ---------------------------------------------------------------------------

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

const RPC = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

function rpcResult(id: string | number | null, result: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function rpcError(id: string | number | null, code: number, message: string, data?: unknown): { jsonrpc: string; id: string | number | null; error: JsonRpcError } {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

// ---------------------------------------------------------------------------
// Werkzeug-Definitionen
// ---------------------------------------------------------------------------

const TOOLS = [
  {
    name: 'publish_model',
    description:
      'Veröffentlicht einen Eintrag (Modell) auf einer oder mehreren Webseiten. ' +
      'Die Läufe starten asynchron und werden nacheinander abgearbeitet. ' +
      'IDs vorher über list_datasets und list_sites ermitteln. ' +
      'Danach mit get_run_status den Fortschritt prüfen (neueste Läufe zuerst).',
    inputSchema: {
      type: 'object',
      properties: {
        datasetId: { type: 'string', description: 'ID des Eintrags (aus list_datasets)' },
        siteIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'IDs der Zielseiten (aus list_sites)',
        },
        loginIds: {
          type: 'object',
          description: 'Optional pro Seite ein Login oder mehrere Logins: { <siteId>: <loginId> | [<loginId>, ...] }',
        },
        allLogins: {
          type: 'boolean',
          description: 'true = auf jeder Zielseite für alle vorhandenen Logins jeweils einen Lauf ausführen',
        },
      },
      required: ['datasetId', 'siteIds'],
    },
  },
  {
    name: 'list_sites',
    description: 'Listet alle angelegten Webseiten mit ihren Abläufen (Flows) auf.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_datasets',
    description: 'Listet alle gespeicherten Einträge (Titel, Tags, Dateien) auf.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_run_status',
    description:
      'Gibt Status, Ergebnis-URL und die letzten Log-Einträge eines Veröffentlichungs-Laufs zurück.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'ID des Laufs' },
      },
      required: ['runId'],
    },
  },
];

function textContent(data: unknown): { content: { type: string; text: string }[] } {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: 'text', text }] };
}

function toolError(message: string): { content: { type: string; text: string }[]; isError: boolean } {
  return { content: [{ type: 'text', text: message }], isError: true };
}

// ---------------------------------------------------------------------------
// Werkzeug-Ausführung
// ---------------------------------------------------------------------------

function callTool(name: string, args: Record<string, unknown> | undefined): { content: { type: string; text: string }[]; isError?: boolean } {
  const a = args ?? {};
  switch (name) {
    case 'list_sites': {
      const sites = storage.listSites().map((s) => ({
        id: s.id,
        name: s.name,
        baseUrl: s.baseUrl,
        logins: storage.listLoginsForSite(s.id).map((login) => ({
          id: login.id,
          name: login.name,
          isDefault: login.isDefault === true,
        })),
        flows: s.flows.map((f) => ({ id: f.id, name: f.name, steps: f.steps.length })),
      }));
      return textContent(sites);
    }

    case 'list_datasets': {
      const datasets = storage.listDatasets().map((d) => ({
        id: d.id,
        title: d.title,
        tags: d.tags,
        files: d.files.map((f) => ({ file: f.originalName, kind: f.kind })),
        updatedAt: d.updatedAt,
      }));
      return textContent(datasets);
    }

    case 'publish_model': {
      const datasetId = a.datasetId;
      const siteIds = a.siteIds;
      if (typeof datasetId !== 'string' || !datasetId) {
        return toolError('datasetId fehlt oder ist ungültig');
      }
      if (!Array.isArray(siteIds) || siteIds.length === 0 || siteIds.some((s) => typeof s !== 'string')) {
        return toolError('siteIds muss ein nicht-leeres Array von Seiten-IDs sein');
      }
      const loginIds = a.loginIds;
      const validLoginIdValue = (value: unknown): boolean =>
        typeof value === 'string' ||
        (Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === 'string' && entry.length > 0));
      if (
        loginIds !== undefined &&
        (
          typeof loginIds !== 'object' ||
          loginIds === null ||
          Array.isArray(loginIds) ||
          Object.values(loginIds as Record<string, unknown>).some((value) => !validLoginIdValue(value))
        )
      ) {
        return toolError('loginIds muss ein Objekt { <siteId>: <loginId> | <loginId>[] } sein');
      }
      if (a.allLogins !== undefined && typeof a.allLogins !== 'boolean') {
        return toolError('allLogins muss ein Boolean sein');
      }
      try {
        const result = startPublish(datasetId, siteIds as string[], undefined, {
          loginIds: loginIds as Record<string, string | string[]> | undefined,
          allLogins: a.allLogins as boolean | undefined,
        });
        return textContent({
          gestartet: true,
          eintrag: result.datasetTitle,
          ziele: result.planned.map((p) => ({ seite: p.siteName, ablauf: p.flowName, login: p.loginName, loginId: p.loginId })),
          hinweis:
            'Läufe werden nacheinander ausgeführt. Aktuelle Läufe und ihre IDs liefert die REST-API ' +
            '(GET /api/runs) oder der Verlauf in der App — danach get_run_status mit der runId aufrufen.',
        });
      } catch (err) {
        if (err instanceof PublishValidationError) return toolError(err.message);
        throw err;
      }
    }

    case 'get_run_status': {
      const runId = a.runId;
      if (typeof runId !== 'string' || !runId) {
        return toolError('runId fehlt oder ist ungültig');
      }
      const run = getRunForApi(runId);
      if (!run) return toolError(`Lauf nicht gefunden: ${runId}`);
      return textContent({
        id: run.id,
        status: run.status,
        eintrag: run.datasetTitle,
        seite: run.siteName,
        ablauf: run.flowName,
        login: run.loginName,
        loginId: run.loginId,
        gestartet: run.startedAt,
        beendet: run.finishedAt,
        ergebnisUrl: run.resultUrl,
        erfasst: run.captured,
        fehler: run.errorMessage,
        letzteLogEintraege: run.log.slice(-8).map((l) => ({
          schritt: l.stepIndex + 1,
          typ: l.stepType,
          status: l.status,
          meldung: l.message,
        })),
      });
    }

    default:
      throw Object.assign(new Error(`Unbekanntes Werkzeug: ${name}`), { rpcCode: RPC.INVALID_PARAMS });
  }
}

// ---------------------------------------------------------------------------
// JSON-RPC Dispatch
// ---------------------------------------------------------------------------

function dispatch(msg: JsonRpcRequest): object | null {
  // null = Notification (keine Antwort)
  const isNotification = msg.id === undefined || msg.id === null;

  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (isNotification) return null;
    return rpcError(msg.id ?? null, RPC.INVALID_REQUEST, 'Ungültige JSON-RPC-2.0-Nachricht');
  }

  const method = msg.method;
  if (method.startsWith('notifications/')) {
    // z. B. notifications/initialized — quittieren, nicht beantworten
    return null;
  }

  if (isNotification) {
    // Unbekannte Notification — stillschweigend ignorieren
    return null;
  }

  // isNotification wurde oben geprüft — id ist hier gesetzt
  const id = msg.id ?? null;

  switch (method) {
    case 'initialize': {
      const requested = msg.params?.protocolVersion;
      const version =
        typeof requested === 'string' && PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : DEFAULT_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'multifile', version: '1.0.0' },
        instructions:
          'MultiPublish veröffentlicht Einträge auf Webseiten. Ablauf: list_datasets und list_sites aufrufen, ' +
          'dann publish_model mit datasetId + siteIds. list_sites enthält auch die Login-IDs pro Seite; ' +
          'optional steuern loginIds oder allLogins die verwendeten Konten. Läufe laufen nacheinander asynchron; ' +
          'Status über get_run_status (runId aus der App/REST-API, neueste Läufe zuerst).',
      });
    }

    case 'ping':
      return rpcResult(id, {});

    case 'tools/list':
      return rpcResult(id, { tools: TOOLS });

    case 'tools/call': {
      const params = msg.params;
      if (!params || typeof params.name !== 'string') {
        return rpcError(id, RPC.INVALID_PARAMS, 'params.name fehlt');
      }
      if (!TOOLS.some((t) => t.name === params.name)) {
        return rpcError(id, RPC.INVALID_PARAMS, `Unbekanntes Werkzeug: ${params.name}`);
      }
      try {
        const result = callTool(params.name, params.arguments as Record<string, unknown> | undefined);
        return rpcResult(id, result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return rpcResult(id, toolError(`Werkzeugfehler: ${message}`));
      }
    }

    default:
      return rpcError(id, RPC.METHOD_NOT_FOUND, `Unbekannte Methode: ${method}`);
  }
}

// ---------------------------------------------------------------------------
// HTTP-Server
// ---------------------------------------------------------------------------

export class McpServer {
  private server: http.Server | null = null;
  private listenPort: number | null = null;
  private lastError: string | undefined;

  get running(): boolean {
    return this.server !== null;
  }

  get port(): number | null {
    return this.listenPort;
  }

  get error(): string | undefined {
    return this.lastError;
  }

  async start(port: number): Promise<void> {
    if (this.server) await this.stop();
    this.lastError = undefined;

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res).catch((err) => {
        console.error('MCP-Server Fehler:', err);
        if (!res.writableEnded) {
          res.statusCode = 500;
          res.end(JSON.stringify(rpcError(null, RPC.INTERNAL_ERROR, 'Interner Serverfehler')));
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      const srv = this.server!;
      const onError = (err: NodeJS.ErrnoException) => {
        this.server = null;
        this.lastError =
          err.code === 'EADDRINUSE'
            ? `Port ${port} ist bereits belegt`
            : err.message;
        reject(new Error(this.lastError));
      };
      srv.once('error', onError);
      srv.listen(port, '127.0.0.1', () => {
        srv.removeListener('error', onError);
        const actual = (srv.address() as AddressInfo)?.port ?? port;
        this.listenPort = actual;
        console.log(`[MultiFile] MCP-Server läuft auf http://127.0.0.1:${actual}/mcp`);
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    const srv = this.server;
    this.server = null;
    this.listenPort = null;
    this.lastError = undefined;
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      console.log('[MultiFile] MCP-Server gestoppt');
    }
  }

  // -------------------------------------------------------------------------

  private checkAuth(req: http.IncomingMessage): boolean {
    const key = loadSettings().apiKey;
    if (!key) return false;
    if (req.headers['x-api-key'] === key) return true;
    const auth = req.headers['authorization'];
    return typeof auth === 'string' && auth === `Bearer ${key}`;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path !== '/mcp') {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: `Unbekannter Pfad: ${path} — der MCP-Endpunkt lautet /mcp` }));
      return;
    }

    if (!this.checkAuth(req)) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: 'Ungültiger oder fehlender API-Schlüssel (x-api-key oder Bearer)' }));
      return;
    }

    if (req.method === 'GET') {
      // Kein serverseitiger SSE-Stream in dieser Minimalimplementierung
      res.statusCode = 405;
      res.setHeader('Allow', 'POST');
      res.end(JSON.stringify({ error: 'Dieser MCP-Server unterstützt nur POST (keine SSE-Streams)' }));
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Allow', 'POST');
      res.end(JSON.stringify({ error: `Methode ${req.method} nicht erlaubt` }));
      return;
    }

    // Body lesen
    let bodyText = '';
    try {
      bodyText = await readBody(req);
    } catch {
      res.statusCode = 413;
      res.end(JSON.stringify(rpcError(null, RPC.PARSE_ERROR, 'Request-Body zu groß oder unlesbar')));
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify(rpcError(null, RPC.PARSE_ERROR, 'Parse error — kein gültiges JSON')));
      return;
    }

    // Batch oder Einzelnachricht
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) {
        res.statusCode = 400;
        res.end(JSON.stringify(rpcError(null, RPC.INVALID_REQUEST, 'Leerer Batch')));
        return;
      }
      const replies = parsed
        .map((m) => dispatch(m as JsonRpcRequest))
        .filter((r) => r !== null);
      if (replies.length === 0) {
        // nur Notifications
        res.statusCode = 202;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify(replies));
      return;
    }

    const reply = dispatch(parsed as JsonRpcRequest);
    if (reply === null) {
      res.statusCode = 202;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.end(JSON.stringify(reply));
  }
}

const MAX_BODY_BYTES = 1024 * 1024;

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}
