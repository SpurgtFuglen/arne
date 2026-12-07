'use strict';

/**
 * Builds the dashboard model: areas (rooms) with the entities allowed to show.
 * This model is the ONLY source of what the frontend knows about. Anything not
 * in it does not exist to the browser, and therefore cannot be controlled.
 */

const log = require('./log');

const CONTROLLABLE = new Set([
  'light', 'switch', 'fan', 'cover', 'climate',
  'lock', 'input_boolean', 'scene', 'script', 'media_player',
]);

class Model {
  constructor(ws, cfg) {
    this.ws = ws;
    this.cfg = cfg;
    this.areas = [];
    this.entities = new Map();   // entity_id -> { entity_id, name, domain, areaId }
    this.states = new Map();     // entity_id -> { state, attributes, last_changed }
    this.revision = 0;
    this.loadedAt = null;
  }

  /** Fetch registries and states, then rebuild the model from scratch. */
  async reload() {
    const [areaReg, deviceReg, entityReg, states] = await Promise.all([
      this.ws.send({ type: 'config/area_registry/list' }),
      this.ws.send({ type: 'config/device_registry/list' }),
      this.ws.send({ type: 'config/entity_registry/list' }),
      this.ws.send({ type: 'get_states' }),
    ]);

    const deviceArea = new Map(deviceReg.map((d) => [d.id, d.area_id || null]));
    const areaById = new Map(areaReg.map((a) => [a.area_id, a]));
    const stateById = new Map(states.map((s) => [s.entity_id, s]));

    const entities = new Map();
    const buckets = new Map();  // areaId | null -> [entity]

    for (const entry of entityReg) {
      const entityId = entry.entity_id;
      const state = stateById.get(entityId);
      if (!state) continue;
      if (!this.isAllowed(entry, state)) continue;

      const areaId = entry.area_id || deviceArea.get(entry.device_id) || null;
      const area = areaId ? areaById.get(areaId) : null;
      if (area && this.isAreaExcluded(area)) continue;

      const domain = entityId.split('.')[0];
      const item = {
        entity_id: entityId,
        name: entry.name
          || (state.attributes && state.attributes.friendly_name)
          || entityId,
        domain,
        device_class: (state.attributes && state.attributes.device_class) || null,
        unit: (state.attributes && state.attributes.unit_of_measurement) || null,
        controllable: CONTROLLABLE.has(domain),
      };

      entities.set(entityId, { ...item, areaId });
      const key = areaId && area ? areaId : '__other__';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }

    const areas = [];
    for (const [key, items] of buckets) {
      const area = key === '__other__' ? null : areaById.get(key);
      areas.push({
        area_id: key,
        name: area ? area.name : this.cfg.otherAreaName,
        icon: area ? area.icon || null : 'mdi:dots-horizontal',
        entities: items.sort((a, b) => a.name.localeCompare(b.name, 'da')),
      });
    }

    this.areas = this.sortAreas(areas);
    this.entities = entities;
    this.states = new Map(
      [...entities.keys()].map((id) => [id, this.slimState(stateById.get(id))]),
    );
    this.revision += 1;
    this.loadedAt = new Date().toISOString();

    log.info(`[model] ${entities.size} entities across ${this.areas.length} areas`);
    return this.areas;
  }

  isAllowed(entry, state) {
    const entityId = entry.entity_id;
    const domain = entityId.split('.')[0];

    if (!this.cfg.includedDomains.includes(domain)) return false;
    if (entry.disabled_by) return false;
    if (!this.cfg.includeHidden && entry.hidden_by) return false;
    if (!this.cfg.includeDiagnostic && entry.entity_category) return false;
    if (state.state === 'unavailable' && !state.attributes) return false;

    const haystack = `${entityId} ${entry.name || ''} ${
      (state.attributes && state.attributes.friendly_name) || ''
    }`.toLowerCase();
    for (const pattern of this.cfg.excludedEntityPatterns) {
      if (haystack.includes(pattern)) return false;
    }
    return true;
  }

  isAreaExcluded(area) {
    const name = (area.name || '').toLowerCase();
    return this.cfg.excludedAreas.includes(name)
      || this.cfg.excludedAreas.includes(area.area_id.toLowerCase());
  }

  sortAreas(areas) {
    const order = this.cfg.areaOrder.map((n) => n.toLowerCase());
    const rank = (area) => {
      if (area.area_id === '__other__') return Number.MAX_SAFE_INTEGER;
      const idx = order.indexOf((area.name || '').toLowerCase());
      return idx === -1 ? order.length : idx;
    };
    return areas.sort((a, b) => rank(a) - rank(b)
      || (a.name || '').localeCompare(b.name || '', 'da'));
  }

  slimState(state) {
    if (!state) return null;
    const attrs = state.attributes || {};
    return {
      state: state.state,
      last_changed: state.last_changed,
      attributes: {
        friendly_name: attrs.friendly_name,
        device_class: attrs.device_class,
        unit_of_measurement: attrs.unit_of_measurement,
        brightness: attrs.brightness,
        color_temp_kelvin: attrs.color_temp_kelvin,
        current_position: attrs.current_position,
        current_temperature: attrs.current_temperature,
        temperature: attrs.temperature,
        hvac_action: attrs.hvac_action,
        supported_color_modes: attrs.supported_color_modes,
      },
    };
  }

  /** Apply one state_changed event. Returns the payload, or null if ignored. */
  applyStateChange(data) {
    if (!data || !this.entities.has(data.entity_id)) return null;
    const slim = this.slimState(data.new_state);
    if (!slim) return null;
    this.states.set(data.entity_id, slim);
    return { entity_id: data.entity_id, ...slim };
  }

  knows(entityId) {
    return this.entities.has(entityId);
  }

  isControllable(entityId) {
    const entity = this.entities.get(entityId);
    return Boolean(entity && entity.controllable);
  }

  snapshot() {
    const out = {};
    for (const [id, state] of this.states) out[id] = state;
    return out;
  }
}

module.exports = { Model, CONTROLLABLE };
