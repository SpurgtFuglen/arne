'use strict';

/**
 * Creates, updates or removes a Lovelace dashboard holding an iframe card that
 * points at the add-on's own ingress_url. This gives the companion app a
 * dashboard it can use as the default, with no manual YAML editing.
 */

const log = require('./log');
const { selfInfo } = require('./ha');

function buildConfig(ingressUrl, title) {
  return {
    views: [
      {
        type: 'panel',
        title,
        cards: [
          {
            type: 'iframe',
            url: ingressUrl,
            aspect_ratio: '100%',
          },
        ],
      },
    ],
  };
}

async function findDashboard(ws, urlPath) {
  const list = await ws.send({ type: 'lovelace/dashboards/list' });
  return (list || []).find((d) => d.url_path === urlPath) || null;
}

async function ensure(ws, cfg) {
  if (!cfg.createLovelaceDashboard) return remove(ws, cfg);

  let ingressUrl;
  try {
    const info = await selfInfo();
    ingressUrl = info.ingress_url;
  } catch (err) {
    log.error(`[lovelace] Could not read ingress_url: ${err.message}`);
    return null;
  }

  if (!ingressUrl) {
    log.error('[lovelace] ingress_url missing from /addons/self/info - skipping');
    return null;
  }

  let dashboard = await findDashboard(ws, cfg.dashboardUrlPath);

  if (!dashboard) {
    log.info(`[lovelace] Creating dashboard "${cfg.dashboardTitle}" (${cfg.dashboardUrlPath})`);
    dashboard = await ws.send({
      type: 'lovelace/dashboards/create',
      url_path: cfg.dashboardUrlPath,
      title: cfg.dashboardTitle,
      icon: 'mdi:cellphone',
      show_in_sidebar: true,
      require_admin: false,
    });
  } else {
    log.debug(`[lovelace] Dashboard ${cfg.dashboardUrlPath} already exists`);
  }

  await ws.send({
    type: 'lovelace/config/save',
    url_path: cfg.dashboardUrlPath,
    config: buildConfig(ingressUrl, cfg.dashboardTitle),
  });

  log.info(`[lovelace] Dashboard now points at ${ingressUrl}`);
  return dashboard;
}

async function remove(ws, cfg) {
  const dashboard = await findDashboard(ws, cfg.dashboardUrlPath);
  if (!dashboard) return null;

  log.info(`[lovelace] Removing dashboard ${cfg.dashboardUrlPath}`);
  await ws.send({
    type: 'lovelace/dashboards/delete',
    dashboard_id: dashboard.id,
  });
  return null;
}

module.exports = { ensure, remove, buildConfig };
