'use strict';

/**
 * Allow-list for service calls. The frontend can only trigger what is listed
 * here, and only on entities that already exist in the dashboard model.
 */

const ALLOWED = {
  light: ['turn_on', 'turn_off', 'toggle'],
  switch: ['turn_on', 'turn_off', 'toggle'],
  fan: ['turn_on', 'turn_off', 'toggle'],
  input_boolean: ['turn_on', 'turn_off', 'toggle'],
  cover: ['open_cover', 'close_cover', 'stop_cover', 'set_cover_position'],
  climate: ['set_temperature', 'set_hvac_mode'],
  lock: ['lock', 'unlock'],
  scene: ['turn_on'],
  script: ['turn_on'],
  media_player: ['media_play', 'media_pause', 'volume_set'],
};

/** Permitted fields in service_data, each with its own validator. */
const FIELDS = {
  brightness_pct: (v) => Number.isFinite(v) && v >= 0 && v <= 100,
  color_temp_kelvin: (v) => Number.isFinite(v) && v >= 1000 && v <= 10000,
  position: (v) => Number.isFinite(v) && v >= 0 && v <= 100,
  temperature: (v) => Number.isFinite(v) && v >= -20 && v <= 40,
  hvac_mode: (v) => ['off', 'heat', 'cool', 'auto', 'dry', 'fan_only', 'heat_cool'].includes(v),
  volume_level: (v) => Number.isFinite(v) && v >= 0 && v <= 1,
};

/**
 * @returns {{ok: true, domain: string, service: string, data: object}
 *          | {ok: false, error: string}}
 */
function validate(body, model) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid request body' };
  }

  const entityId = String(body.entity_id || '');
  const service = String(body.service || '');

  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(entityId)) {
    return { ok: false, error: 'Invalid entity_id' };
  }
  if (!model.knows(entityId)) {
    return { ok: false, error: 'Entity is not present on the dashboard' };
  }
  if (!model.isControllable(entityId)) {
    return { ok: false, error: 'Entity is not controllable' };
  }

  const domain = entityId.split('.')[0];
  const allowedServices = ALLOWED[domain];
  if (!allowedServices || !allowedServices.includes(service)) {
    return { ok: false, error: `Service ${domain}.${service} is not allowed` };
  }

  const incoming = body.data && typeof body.data === 'object' ? body.data : {};
  const data = {};
  for (const [key, value] of Object.entries(incoming)) {
    const check = FIELDS[key];
    if (!check) return { ok: false, error: `Field ${key} is not allowed` };
    if (!check(value)) return { ok: false, error: `Invalid value for ${key}` };
    data[key] = value;
  }

  return { ok: true, domain, service, data: { ...data, entity_id: entityId } };
}

module.exports = { validate, ALLOWED, FIELDS };
