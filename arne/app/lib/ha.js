'use strict';

/**
 * All communication with Home Assistant happens HERE, server-side.
 * SUPERVISOR_TOKEN must never leave this process.
 */

const WebSocket = require('ws');
const log = require('./log');

const TOKEN = process.env.SUPERVISOR_TOKEN || '';
const CORE_REST = 'http://supervisor/core/api';
const CORE_WS = 'ws://supervisor/core/websocket';
const SUPERVISOR_REST = 'http://supervisor';

if (!TOKEN) {
  log.fatal('SUPERVISOR_TOKEN is missing - the backend cannot reach Home Assistant.');
}

const authHeaders = () => ({
  Authorization: `Bearer ${TOKEN}`,
  'Content-Type': 'application/json',
});

/** --- REST --------------------------------------------------------------- */

async function restFetch(base, path, { method = 'GET', body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${method} ${path} → ${res.status} ${res.statusText} ${text.slice(0, 200)}`);
  }
  const type = res.headers.get('content-type') || '';
  return type.includes('application/json') ? res.json() : res.text();
}

const core = (path, opts) => restFetch(CORE_REST, path, opts);

/** The add-on's own info object, including ingress_url. */
async function selfInfo() {
  const payload = await restFetch(SUPERVISOR_REST, '/addons/self/info');
  return payload && payload.data ? payload.data : payload;
}

/** --- WebSocket ---------------------------------------------------------- */

class HaWebSocket {
  constructor() {
    this.ws = null;
    this.ready = false;
    this.nextId = 1;
    this.pending = new Map();      // id -> {resolve, reject}
    this.subscriptions = new Map(); // id -> handler
    this.listeners = new Set();     // state_changed listeners
    this.reconnectDelay = 2000;
    this.onReadyHooks = new Set();
  }

  onReady(fn) {
    this.onReadyHooks.add(fn);
    if (this.ready) fn();
  }

  onStateChanged(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  connect() {
    if (this.ws) return;
    log.debug('[ws] Connecting to Home Assistant…');

    const ws = new WebSocket(CORE_WS);
    this.ws = ws;

    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      this.handleMessage(msg);
    });

    ws.on('close', () => {
      log.warning(`[ws] Connection closed - retrying in ${this.reconnectDelay / 1000}s`);
      this.teardown();
      setTimeout(() => this.connect(), this.reconnectDelay);
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
    });

    ws.on('error', (err) => log.warning(`[ws] Error: ${err.message}`));
  }

  teardown() {
    this.ready = false;
    this.ws = null;
    for (const { reject } of this.pending.values()) {
      reject(new Error('WebSocket closed'));
    }
    this.pending.clear();
    this.subscriptions.clear();
  }

  handleMessage(msg) {
    switch (msg.type) {
      case 'auth_required':
        this.ws.send(JSON.stringify({ type: 'auth', access_token: TOKEN }));
        return;

      case 'auth_ok':
        log.info('[ws] Authenticated with Home Assistant');
        this.ready = true;
        this.reconnectDelay = 2000;
        this.subscribeStateChanged();
        for (const hook of this.onReadyHooks) {
          Promise.resolve().then(hook).catch((e) => log.error(`[ws] onReady: ${e.message}`));
        }
        return;

      case 'auth_invalid':
        log.fatal('[ws] Token rejected by Home Assistant');
        return;

      case 'result': {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.success) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error ? msg.error.message : 'unknown WebSocket error'));
        return;
      }

      case 'event': {
        const handler = this.subscriptions.get(msg.id);
        if (handler) handler(msg.event);
        return;
      }

      default:
        log.trace(`[ws] Unhandled message: ${msg.type}`);
    }
  }

  send(payload) {
    return new Promise((resolve, reject) => {
      if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket not ready'));
        return;
      }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ ...payload, id }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Timeout on ${payload.type}`));
        }
      }, 15000);
    });
  }

  subscribeStateChanged() {
    const id = this.nextId++;
    this.subscriptions.set(id, (event) => {
      if (!event || event.event_type !== 'state_changed') return;
      for (const fn of this.listeners) {
        try {
          fn(event.data);
        } catch (e) {
          log.error(`[ws] Listener failed: ${e.message}`);
        }
      }
    });
    this.ws.send(JSON.stringify({ id, type: 'subscribe_events', event_type: 'state_changed' }));
  }
}

module.exports = { core, selfInfo, HaWebSocket, hasToken: Boolean(TOKEN) };
