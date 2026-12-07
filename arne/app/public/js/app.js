// Assembles the dashboard: fetches the model, builds the rooms and keeps the
// cards up to date. Deliberately simple - this is the reference view that
// proves the backend, the filtering and the live updates all work.

import { getConfig, getStates, subscribe } from './api.js';
import { isToggleEntity, createToggleCard } from './lights.js';
import { isSensorEntity, createSensorCard } from './sensors.js';

const roomsEl = document.getElementById('rooms');
const placeholderEl = document.getElementById('placeholder');
const summaryEl = document.getElementById('summary');
const statusDotEl = document.getElementById('status-dot');
const statusLabelEl = document.getElementById('status-label');

/** entity_id -> { update } */
const cards = new Map();
let revision = null;

const STATUS = {
  live: ['dot--live', 'Realtid'],
  polling: ['dot--pending', 'Opdaterer hvert 4. sek.'],
  offline: ['dot--offline', 'Ingen forbindelse'],
};

function setStatus(kind) {
  const [cls, label] = STATUS[kind] || STATUS.offline;
  statusDotEl.className = `dot ${cls}`;
  statusLabelEl.textContent = label;
}

function showError(message) {
  let banner = document.getElementById('banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'banner';
    banner.className = 'banner';
    roomsEl.prepend(banner);
  }
  banner.textContent = message;
  clearTimeout(showError.timer);
  showError.timer = setTimeout(() => banner.remove(), 6000);
}

function buildCard(entity) {
  if (isToggleEntity(entity)) return createToggleCard(entity, showError);
  if (isSensorEntity(entity)) return createSensorCard(entity);
  return null;
}

function renderAreas(areas) {
  cards.clear();
  roomsEl.textContent = '';

  if (!areas.length) {
    const empty = document.createElement('div');
    empty.className = 'placeholder';
    empty.innerHTML = '<p>Ingen enheder matcher filtrene i add-on-konfigurationen.</p>';
    roomsEl.append(empty);
    return;
  }

  for (const area of areas) {
    const section = document.createElement('section');
    section.className = 'room';

    const header = document.createElement('div');
    header.className = 'room__header';

    const name = document.createElement('h2');
    name.className = 'room__name';
    name.textContent = area.name;

    const meta = document.createElement('span');
    meta.className = 'room__meta';
    meta.textContent = `${area.entities.length} ${
      area.entities.length === 1 ? 'enhed' : 'enheder'
    }`;

    header.append(name, meta);

    const grid = document.createElement('div');
    grid.className = 'grid';

    for (const entity of area.entities) {
      const card = buildCard(entity);
      if (!card) continue;
      cards.set(entity.entity_id, card);
      grid.append(card.element);
    }

    section.append(header, grid);
    roomsEl.append(section);
  }
}

function applyStates(states) {
  for (const [entityId, state] of Object.entries(states)) {
    const card = cards.get(entityId);
    if (card) card.update(state);
  }
}

async function load() {
  const config = await getConfig();
  revision = config.revision;

  const total = config.areas.reduce((sum, area) => sum + area.entities.length, 0);
  summaryEl.textContent = `${total} enheder i ${config.areas.length} rum`;
  document.getElementById('footer-note').textContent =
    `Arne · testvisning · opdateret ${new Date(config.loaded_at).toLocaleTimeString('da-DK')}`;

  if (placeholderEl) placeholderEl.remove();
  renderAreas(config.areas);

  const { states } = await getStates();
  applyStates(states);
}

async function start() {
  try {
    await load();
  } catch (err) {
    summaryEl.textContent = 'Kunne ikke hente data';
    showError(`Backend did not respond: ${err.message}`);
    setStatus('offline');
    setTimeout(start, 5000);
    return;
  }

  subscribe({
    onState: (update) => {
      const card = cards.get(update.entity_id);
      if (card) card.update(update);
    },
    onReload: () => {
      load().catch((err) => showError(err.message));
    },
    onStatus: setStatus,
  });
}

start();
