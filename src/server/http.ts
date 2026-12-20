/**
 * Local HTTP server for the room. JSON API under /api, built client under /.
 * Clients poll GET /api/state (plan §2: "clients poll for updates").
 * Tokens travel in the Authorization header, never in URLs or logs.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { DomesticOrders, Phase } from '../engine/types.js';
import type { CommandRequest, Room, RoomResult } from './room.js';
import type { SoloHost } from './solo.js';

const MAX_BODY = 64 * 1024;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function send(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(text);
}

/**
 * Room refusals (not seated, paused, seat taken, wrong code…) are ordinary game answers, not transport
 * failures: they are sent as HTTP 200 with ok:false and the logical status in the body. Browsers log every
 * 4xx response as a console error, and a pause or a seat move is normal play.
 */
function reply(res: ServerResponse, r: RoomResult<object>) {
  if (r.ok) send(res, 200, r);
  else send(res, 200, { ok: false, status: r.status, code: r.code, message: r.message });
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request body too large'), { status: 413 });
    chunks.push(c as Buffer);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v as Record<string, unknown>;
  } catch {
    throw Object.assign(new Error('Body must be a JSON object'), { status: 400 });
  }
}

function bearer(req: IncomingMessage): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

function serveStatic(root: string, urlPath: string, res: ServerResponse) {
  const rootAbs = resolve(root);
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath.split('?')[0]!);
  } catch {
    return send(res, 400, { ok: false, code: 'BAD_URL', message: 'Malformed address' });
  }
  if (rel === '/' || !extname(rel)) rel = '/index.html'; // single-page app
  const file = resolve(join(rootAbs, normalize(rel)));
  if (!file.startsWith(rootAbs + sep)) return send(res, 403, { ok: false, code: 'FORBIDDEN', message: 'Forbidden' });
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (!existsSync(join(rootAbs, 'index.html'))) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Client not built. Run `npm run room` (it builds the client first).');
    }
    return send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found' });
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': rel === '/index.html' ? 'no-store' : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
  });
  createReadStream(file).pipe(res);
}

/**
 * Serve one room (a group game), or, with `solo`, whichever solo game is current. The solo controls
 * (/api/solo/...) exist only on a solo server, which the launcher binds to this machine alone.
 */
export function createRoomServer(fixed: Room | null, opts: { clientDir: string; log?: (line: string) => void; solo?: SoloHost }): Server {
  const log = opts.log ?? (() => {});
  const solo = opts.solo;
  return createServer(async (req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://local');
    } catch {
      return send(res, 400, { ok: false, code: 'BAD_URL', message: 'Malformed address' }); // never let a bad URL stop the room
    }
    const path = url.pathname;
    try {
      if (!path.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { ok: false, code: 'METHOD', message: 'Method not allowed' });
        return serveStatic(opts.clientDir, path, res);
      }
      const token = bearer(req);
      if (solo && path.startsWith('/api/solo/')) {
        if (req.method === 'GET' && path === '/api/solo/status') return send(res, 200, { ok: true, ...solo.status() });
        if (req.method === 'GET' && path === '/api/solo/flags') return send(res, 200, { ok: true, flags: solo.flags() });
        if (req.method !== 'POST') return send(res, 405, { ok: false, code: 'METHOD', message: 'Method not allowed' });
        const body = await readJson(req);
        if (path === '/api/solo/start') return reply(res, solo.start(String(body['nation'] ?? ''), String(body['level'] ?? 'steady')));
        if (path === '/api/solo/continue') return reply(res, solo.continue());
        if (path === '/api/solo/restore') return reply(res, solo.restore(String(body['file'] ?? '')));
        if (path === '/api/solo/flag') return reply(res, solo.flag(token, String(body['note'] ?? '')));
        if (path === '/api/solo/rewind') return reply(res, solo.rewind(token, Number(body['round'])));
        return send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Unknown endpoint' });
      }
      const room = solo ? solo.room : fixed;
      if (!room) return send(res, 401, { ok: false, code: 'NO_GAME', message: 'No game in progress. Start one from the home screen.' });
      if (req.method === 'GET') {
        if (path === '/api/lobby') return send(res, 200, { ok: true, ...room.meta() });
        if (path === '/api/state') {
          const since = Number(url.searchParams.get('since') ?? 0);
          const r = room.view(token);
          // Unchanged game state: still send the small room metadata, since connection lights and "time is up" change with the clock alone.
          if (r.ok && since && since === r.view.rev) {
            const { projection: _p, seatFlow: _s, admin: _a, ...meta } = r.view;
            return send(res, 200, { ok: true, unchanged: true, ...meta });
          }
          return reply(res, r);
        }
        if (path === '/api/facilitator/export') return reply(res, room.export(token));
        return send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Unknown endpoint' });
      }
      if (req.method !== 'POST') return send(res, 405, { ok: false, code: 'METHOD', message: 'Method not allowed' });
      const body = await readJson(req);
      switch (path) {
        case '/api/join':
          return reply(res, room.join(String(body['roomCode'] ?? ''), String(body['nation'] ?? '')));
        case '/api/rejoin':
          return reply(res, room.rejoin(String(body['roomCode'] ?? ''), String(body['nation'] ?? ''), String(body['rejoinCode'] ?? '')));
        case '/api/command': {
          const r = room.command(token, body as unknown as CommandRequest);
          if (r.ok) log(`${r.commandId} ${String(body['type'])} ${r.accepted ? 'accepted' : `rejected ${r.code}`}`);
          return reply(res, r);
        }
        case '/api/preview/domestic':
          return reply(res, room.previewDomestic(token, body['orders'] as DomesticOrders));
        case '/api/facilitator/pause':
          return reply(res, room.setPaused(token, body['paused'] === true));
        case '/api/facilitator/clock':
          return reply(res, room.clockAction(token, body['action'] as 'start' | 'stop' | 'reset' | 'add', Number(body['seconds'] ?? 0)));
        case '/api/ready':
          return reply(res, room.setReady(token, body['ready'] !== false, Number(body['round']), String(body['phase']) as Phase));
        case '/api/extend':
          return reply(res, room.extend(token, Number(body['round']), String(body['phase']) as Phase));
        case '/api/close-phase':
          return reply(res, room.closeByPlayer(token, Number(body['round']), String(body['phase']) as Phase));
        case '/api/facilitator/bots':
          return reply(res, room.setBots(token, body['enabled'] === true));
        case '/api/facilitator/release-seat':
          return reply(res, room.releaseSeat(token, String(body['nation'] ?? '')));
        default:
          return send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Unknown endpoint' });
      }
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (status === 500) log(`ERROR ${(e as Error).stack ?? String(e)}`);
      send(res, status, { ok: false, code: status === 500 ? 'SERVER_ERROR' : 'BAD_REQUEST', message: status === 500 ? 'Server error (see the room log)' : (e as Error).message });
    }
  });
}
