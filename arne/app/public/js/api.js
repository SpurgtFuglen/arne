// Every call goes to the add-on's own backend using RELATIVE paths, so it
// keeps working behind the Ingress proxy. No tokens ever live in the browser.

const POLL_INTERVAL = 4000;

async function getJson(path) {
  const res = await fetch(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json();
}

export const getConfig = () => getJson('./api/config');
export const getStates = () => getJson('./api/states');
export const getHealth = () => getJson('./api/health');

export async function callService(entityId, service, data = {}) {
  const res = await fetch('./api/service', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity_id: entityId, service, data }),
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload.error || `Call failed (${res.status})`);
  }
  return res.json();
}

/**
 * Live updates over SSE, falling back to polling every 4 seconds if the stream
 * cannot be established or drops.
 *
 * @param {{onState: Function, onReload: Function, onStatus: Function}} handlers
 */
export function subscribe({ onState, onReload, onStatus }) {
  let source = null;
  let pollTimer = null;
  let stopped = false;

  const startPolling = () => {
    if (pollTimer || stopped) return;
    onStatus('polling');
    pollTimer = setInterval(async () => {
      try {
        const { states } = await getStates();
        for (const [entityId, state] of Object.entries(states)) {
          onState({ entity_id: entityId, ...state });
        }
        onStatus('polling');
      } catch {
        onStatus('offline');
      }
    }, POLL_INTERVAL);
  };

  const stopPolling = () => {
    if (!pollTimer) return;
    clearInterval(pollTimer);
    pollTimer = null;
  };

  const connect = () => {
    if (stopped) return;
    try {
      source = new EventSource('./api/events');
    } catch {
      startPolling();
      return;
    }

    source.addEventListener('hello', () => {
      stopPolling();
      onStatus('live');
    });

    source.addEventListener('state', (event) => {
      try {
        onState(JSON.parse(event.data));
      } catch {
        /* ignore malformed frame */
      }
    });

    source.addEventListener('reload', () => onReload());

    source.addEventListener('error', () => {
      // EventSource reconnects on its own; polling covers the gap meanwhile.
      startPolling();
    });
  };

  connect();

  return () => {
    stopped = true;
    stopPolling();
    if (source) source.close();
  };
}
