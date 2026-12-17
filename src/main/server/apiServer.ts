import * as http from 'http';
import type { AddressInfo } from 'net';
import { storage } from '../storage';
import { sessionManager } from '../browser/sessionManager';
import { loadSettings } from './settings';
import {
  PublishValidationError,
  listRunsForApi,
  getRunForApi,
  publishQueueLength,
  startPublish,
} from './publishService';

/**
 * Lokale HTTP-API von MultiFile — bewusst ohne Framework, nur node:http.
 *
 * Sicherheit:
 *  - Bindet ausschließlich auf 127.0.0.1 (kein Zugriff aus dem Netzwerk).
 *  - Jeder Endpunkt verlangt den Header `x-api-key` mit dem Schlüssel
 *    aus den Einstellungen, sonst 401.
 *
 * Endpunkte (alle JSON):
 *  - GET  /api/status       Serverinfo: Version, Uptime, Warteschlange
 *  - GET  /api/sites        alle Seiten inkl. ihrer Abläufe
 *  - GET  /api/datasets     alle Einträge
 *  - GET  /api/forms        alle Formular-Vorlagen
 *  - GET  /api/logins       alle Logins, optional ?siteId=<id>
 *  - POST /api/publish      Body: { datasetId, siteIds: string[], flowIds?,
 *                           loginIds?: { <siteId>: <loginId> | <loginId>[] },
 *                           allLogins?: boolean }
 *                           startet Veröffentlichungs-Läufe (asynchron, seriell)
 *  - GET  /api/runs         Lauf-Historie (neueste zuerst), optional ?limit=N
 *  - GET  /api/runs/<id>    einzelner Lauf inkl. Status, Log und resultUrl
 *  - GET  /api/sites/<id>/sessions   Cookies/localStorage der Logins einer Seite;
 *                           ohne Werte, mit ?includeValues=1 vollständig (Zugangsdaten!)
 *
 * Fehler kommen als { "error": "…" } mit passendem HTTP-Statuscode zurück.
 */

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB — mehr braucht die API nie
const startedAt = Date.now();

export class ApiServer {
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
        console.error('API-Server Fehler:', err);
        sendJson(res, 500, { error: 'Interner Serverfehler' });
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
        console.log(`[MultiFile] Lokale API läuft auf http://127.0.0.1:${actual}/api/status`);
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
      console.log('[MultiFile] Lokale API gestoppt');
    }
  }

  // -------------------------------------------------------------------------

  private checkAuth(req: http.IncomingMessage): boolean {
    const key = loadSettings().apiKey;
    if (!key) return false;
    return req.headers['x-api-key'] === key;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (!this.checkAuth(req)) {
      sendJson(res, 401, { error: 'Ungültiger oder fehlender x-api-key Header' });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = req.method ?? 'GET';

    try {
      if (method === 'GET' && path === '/api/status') {
        sendJson(res, 200, {
          name: 'MultiPublish API',
          server: 'multifile-api',
          apiVersion: 1,
          uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
          publishQueueLength: publishQueueLength(),
          time: new Date().toISOString(),
          endpoints: [
            'GET /api/status',
            'GET /api/sites',
            'GET /api/datasets',
            'GET /api/forms',
            'GET /api/logins',
            'POST /api/publish',
            'GET /api/runs',
            'GET /api/runs/<id>',
            'GET /api/sites/<id>/sessions',
          ],
        });
        return;
      }

      if (method === 'GET' && path === '/api/sites') {
        sendJson(res, 200, storage.listSites());
        return;
      }

      if (method === 'GET' && path === '/api/datasets') {
        sendJson(res, 200, storage.listDatasets());
        return;
      }

      if (method === 'GET' && path === '/api/forms') {
        sendJson(res, 200, storage.listForms());
        return;
      }

      if (method === 'GET' && path === '/api/logins') {
        const siteId = url.searchParams.get('siteId') ?? undefined;
        const logins = storage.listLogins().filter((login) => !siteId || login.siteId === siteId);
        sendJson(res, 200, logins);
        return;
      }

      if (method === 'POST' && path === '/api/publish') {
        const body = await readJsonBody(req);
        if (typeof body.datasetId !== 'string' || !body.datasetId) {
          sendJson(res, 400, { error: 'datasetId fehlt oder ist ungültig' });
          return;
        }
        if (!Array.isArray(body.siteIds) || body.siteIds.some((s) => typeof s !== 'string')) {
          sendJson(res, 400, { error: 'siteIds muss ein Array von Seiten-IDs (Strings) sein' });
          return;
        }
        const flowIds = body.flowIds;
        if (flowIds !== undefined && (typeof flowIds !== 'object' || flowIds === null || Array.isArray(flowIds))) {
          sendJson(res, 400, { error: 'flowIds muss ein Objekt { <siteId>: <flowId> } sein' });
          return;
        }
        const loginIds = body.loginIds;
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
          sendJson(res, 400, { error: 'loginIds muss ein Objekt { <siteId>: <loginId> | <loginId>[] } sein' });
          return;
        }
        if (body.allLogins !== undefined && typeof body.allLogins !== 'boolean') {
          sendJson(res, 400, { error: 'allLogins muss ein Boolean sein' });
          return;
        }
        const result = startPublish(
          body.datasetId,
          body.siteIds as string[],
          flowIds as Record<string, string> | undefined,
          {
            loginIds: loginIds as Record<string, string | string[]> | undefined,
            allLogins: body.allLogins as boolean | undefined,
          },
        );
        sendJson(res, 202, result);
        return;
      }

      if (method === 'GET' && path === '/api/runs') {
        const limit = Number(url.searchParams.get('limit')) || undefined;
        sendJson(res, 200, listRunsForApi(limit));
        return;
      }

      const runMatch = /^\/api\/runs\/([a-zA-Z0-9_-]+)$/.exec(path);
      if (method === 'GET' && runMatch) {
        const run = getRunForApi(runMatch[1]);
        if (!run) {
          sendJson(res, 404, { error: `Lauf nicht gefunden: ${runMatch[1]}` });
          return;
        }
        sendJson(res, 200, run);
        return;
      }

      // Session-Daten einer Seite: standardmäßig nur Schlüsselnamen und
      // Ablauf-Auswertung, mit ?includeValues=1 auch die vollständigen Werte
      // (Achtung: das sind vollwertige Zugangsdaten!). Ohne loginId werden
      // alle Logins der Seite ausgelesen.
      const sessionsMatch = /^\/api\/sites\/([a-zA-Z0-9_-]+)\/sessions$/.exec(path);
      if (method === 'GET' && sessionsMatch) {
        const siteId = sessionsMatch[1];
        const site = storage.getSite(siteId);
        if (!site) {
          sendJson(res, 404, { error: `Seite nicht gefunden: ${siteId}` });
          return;
        }
        const loginId = url.searchParams.get('loginId') ?? undefined;
        const includeValues = url.searchParams.get('includeValues') === '1';
        const logins = loginId
          ? storage.listLoginsForSite(siteId).filter((login) => login.id === loginId)
          : storage.listLoginsForSite(siteId);
        if (logins.length === 0) {
          sendJson(res, 404, { error: loginId ? `Login nicht gefunden: ${loginId}` : 'Keine Logins für diese Seite' });
          return;
        }
        const nowSec = Math.floor(Date.now() / 1000);
        const sessions = [];
        for (const login of logins) {
          try {
            const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
            sessions.push({
              loginId: login.id,
              loginName: login.name,
              readAt: new Date().toISOString(),
              cookies: snapshot.cookies.map((cookie) => ({
                name: cookie.name,
                domain: cookie.domain,
                expires: cookie.expires,
                expiresAt: cookie.expires > 0 ? new Date(cookie.expires * 1000).toISOString() : null,
                sessionCookie: cookie.expires <= 0,
                expired: cookie.expires > 0 && cookie.expires < nowSec,
                ...(includeValues ? { value: cookie.value } : {}),
              })),
              localStorage: snapshot.localStorage.map((entry) => ({
                key: entry.key,
                ...(includeValues ? { value: entry.value } : {}),
              })),
            });
          } catch (err) {
            sessions.push({
              loginId: login.id,
              loginName: login.name,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        sendJson(res, 200, loginId ? sessions[0] : sessions);
        return;
      }

      sendJson(res, 404, { error: `Unbekannter Endpunkt: ${method} ${path}` });
    } catch (err) {
      if (err instanceof PublishValidationError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      if (err instanceof BodyParseError) {
        sendJson(res, 400, { error: err.message });
        return;
      }
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// Helfer
// ---------------------------------------------------------------------------

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.end(JSON.stringify(data, null, 2));
}

class BodyParseError extends Error {}

export function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyParseError('Request-Body zu groß (Limit: 1 MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new BodyParseError('Request-Body muss ein JSON-Objekt sein'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new BodyParseError('Request-Body ist kein gültiges JSON'));
      }
    });
    req.on('error', () => reject(new BodyParseError('Request konnte nicht gelesen werden')));
  });
}
