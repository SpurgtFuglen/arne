#!/usr/bin/with-contenv bashio
# shellcheck shell=bash
set -e

bashio::log.level "$(bashio::config 'log_level')"
bashio::log.info "Starting Arne…"

if ! bashio::var.has_value "${SUPERVISOR_TOKEN:-}"; then
  bashio::exit.nok "SUPERVISOR_TOKEN is missing - is homeassistant_api enabled in config.yaml?"
fi

cd /opt/arne || bashio::exit.nok "Cannot find /opt/arne"
exec node server.js
