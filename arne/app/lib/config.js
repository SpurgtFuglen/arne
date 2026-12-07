'use strict';

const fs = require('fs');

const OPTIONS_PATH = process.env.ARNE_OPTIONS_PATH || '/data/options.json';

const DEFAULTS = {
  create_lovelace_dashboard: true,
  dashboard_url_path: 'hjem-mobil',
  dashboard_title: 'Hjem (Mobil)',
  included_domains: ['light', 'switch', 'sensor', 'binary_sensor', 'cover', 'climate'],
  excluded_entity_patterns: ['browser_mod', 'tesla', 'mower'],
  excluded_areas: [],
  area_order: [],
  other_area_name: 'Øvrige',
  include_diagnostic: false,
  include_hidden: false,
  log_level: 'info',
};

function readOptions() {
  try {
    const raw = fs.readFileSync(OPTIONS_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`[config] Could not read ${OPTIONS_PATH}: ${err.message}`);
    }
    return {};
  }
}

function asArray(value, fallback) {
  if (!Array.isArray(value)) return fallback;
  return value.map((v) => String(v)).filter((v) => v.length > 0);
}

function load() {
  const raw = readOptions();
  return {
    createLovelaceDashboard: raw.create_lovelace_dashboard !== false,
    dashboardUrlPath: String(raw.dashboard_url_path || DEFAULTS.dashboard_url_path),
    dashboardTitle: String(raw.dashboard_title || DEFAULTS.dashboard_title),
    includedDomains: asArray(raw.included_domains, DEFAULTS.included_domains),
    excludedEntityPatterns: asArray(raw.excluded_entity_patterns, DEFAULTS.excluded_entity_patterns)
      .map((p) => p.toLowerCase()),
    excludedAreas: asArray(raw.excluded_areas, DEFAULTS.excluded_areas).map((a) => a.toLowerCase()),
    areaOrder: asArray(raw.area_order, DEFAULTS.area_order),
    otherAreaName: String(raw.other_area_name || DEFAULTS.other_area_name),
    includeDiagnostic: raw.include_diagnostic === true,
    includeHidden: raw.include_hidden === true,
    logLevel: String(raw.log_level || DEFAULTS.log_level),
  };
}

module.exports = { load, DEFAULTS };
