'use strict';

/**
 * Arne - backend.
 *
 * Security basis (do not change without reading CLAUDE.md):
 *  1. The server rejects every connection that does not come from Home
 *     Assistant's Ingress proxy (172.30.32.2).
 *  2. SUPERVISOR_TOKEN is used here on the server side only.
 *  3. The frontend can only call /api/*, and only on entities in the model.
 */

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const log = require('./lib/log');
const loadConfig = require('./lib/config').load;
const { core, HaWebSocket, hasToken } = require('./lib/ha');
const { Model } = require('./lib/model');
const services = require('./lib/services');
const lovelace = require('./lib/lovelace');

const PORT = Number(process.env.INGRESS_PORT || 8099);
const INGRESS_IP = '172.30.32.2';
// Development outside Home Assistant only. Never set in the add-on config.
const DEV_ALLOW_HOST = process.env.ARNE_DEV_ALLOW_HOST === '1';
const PUBLIC_DIR = path.join(__dirname, 'public');

const cfg = loadConfig();
log.setLevel(cfg.logLevel);

const ws = new HaWebSocket();
const model = new Model(ws, cfg);
const sseClients = new Set();

/** --- Security ---------------------------------------------------------- */

function remoteIp(req) {
  const raw = req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

function isAllowedClient(req) {
  const ip = remoteIp(req);
  if (ip === INGRESS_IP) return true;
  if (DEV_ALLOW_HOST && (ip === '127.0.0.1' || ip === '::1')) return true;
  return false;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

function baseHeaders(extra = {}) {
  return {
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN',
    ...extra,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  }));
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
  res.end(text);
}

/** --- Static files ----------------------------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

async function serveStatic(req, res, urlPath) {
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC_DIR, relative);

  // No way out of public/
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  try {
    const stat = await fsp.stat(target);
    if (stat.isDirectory()) {
      sendText(res, 404, 'Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, baseHeaders({
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache',
    }));
    fs.createReadStream(target).pipe(res);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

/** --- API ---------------------------------------------------------------- */

function readBody(req, limit = 8 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function openEventStream(req, res) {
  res.writeHead(200, baseHeaders({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  }));
  res.write('retry: 4000\n\n');
  res.write(`event: hello\ndata: ${JSON.stringify({ revision: model.revision })}\n\n`);

  const client = { res };
  sseClients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed below */
    }
  }, 25000);

  const close = () => {
    clearInterval(heartbeat);
    sseClients.delete(client);
  };
  req.on('close', close);
  res.on('error', close);
}

function broadcast(event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function handleApi(req, res, urlPath) {
  if (req.method === 'GET' && urlPath === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      ha_connected: ws.ready,
      entities: model.entities.size,
      areas: model.areas.length,
      loaded_at: model.loadedAt,
      revision: model.revision,
    });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/config') {
    if (!model.loadedAt) {
      sendJson(res, 503, { error: 'Model is not ready yet' });
      return;
    }
    sendJson(res, 200, {
      revision: model.revision,
      loaded_at: model.loadedAt,
      areas: model.areas,
      ui: {
        other_area_name: cfg.otherAreaName,
        dashboard_title: cfg.dashboardTitle,
      },
    });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/states') {
    sendJson(res, 200, { revision: model.revision, states: model.snapshot() });
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/events') {
    openEventStream(req, res);
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/service') {
    let body;
    try {
      body = await readBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return;
    }

    const check = services.validate(body, model);
    if (!check.ok) {
      log.warning(`[api] Rejected service call: ${check.error}`);
      sendJson(res, 403, { error: check.error });
      return;
    }

    try {
      await core(`/services/${check.domain}/${check.service}`, {
        method: 'POST',
        body: check.data,
      });
      sendJson(res, 200, { ok: true });
    } catch (err) {
      log.error(`[api] Service call failed: ${err.message}`);
      sendJson(res, 502, { error: 'Home Assistant rejected the call' });
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/reload') {
    try {
      await model.reload();
      broadcast('reload', { revision: model.revision });
      sendJson(res, 200, { ok: true, revision: model.revision });
    } catch (err) {
      sendJson(res, 502, { error: err.message });
    }
    return;
  }

  sendJson(res, 404, { error: 'Unknown endpoint' });
}

/** --- Server ------------------------------------------------------------- */

const server = http.createServer((req, res) => {
  if (!isAllowedClient(req)) {
    log.warning(`[http] Rejected connection from ${remoteIp(req)}`);
    sendText(res, 403, 'Only reachable through Home Assistant Ingress');
    return;
  }

  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }

  if (urlPath.startsWith('/api/')) {
    handleApi(req, res, urlPath).catch((err) => {
      log.error(`[http] Unexpected error: ${err.stack || err.message}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal error' });
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed');
    return;
  }

  serveStatic(req, res, urlPath).catch(() => sendText(res, 500, 'Internal error'));
});

/** --- Startup ------------------------------------------------------------ */

ws.onStateChanged((data) => {
  const update = model.applyStateChange(data);
  if (update) broadcast('state', update);
});

ws.onReady(async () => {
  try {
    await model.reload();
    broadcast('reload', { revision: model.revision });
  } catch (err) {
    log.error(`[start] Could not build the model: ${err.message}`);
  }

  try {
    await lovelace.ensure(ws, cfg);
  } catch (err) {
    log.error(`[start] Lovelace dashboard: ${err.message}`);
  }
});

if (!hasToken) {
  log.fatal('No SUPERVISOR_TOKEN - stopping.');
  process.exit(1);
}

ws.connect();

server.listen(PORT, '0.0.0.0', () => {
  log.info(`Arne listening on port ${PORT} (Ingress ${INGRESS_IP} only)`);
  if (DEV_ALLOW_HOST) log.warning('ARNE_DEV_ALLOW_HOST=1 - localhost is temporarily permitted');
});

const shutdown = (signal) => {
  log.info(`Received ${signal} - shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
