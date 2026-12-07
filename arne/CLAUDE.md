# Project rules for Arne

This document is binding for every change to the add-on, whether made by a
person or an AI assistant. Read it before the first edit.

## What Arne is

A **local Home Assistant add-on with Ingress** that hosts a custom dashboard.

The choice of an add-on over `/config/www/` is deliberate. Files in
`/config/www/` are served from `/local/…` **without authentication**. On an
instance that is reachable from the internet — through a tunnel, a reverse
proxy, or a forwarded port — that means anyone with the URL can fetch them.
Serving the dashboard from the add-on puts it behind Home Assistant's own
login instead.

## Security guarantees — do not break these

1. **Nothing is publicly served.**
   Never write to `/config/www/`. All files are served by the add-on's own
   Node.js server and rendered behind Home Assistant's login via Ingress
   (`ingress: true`, `panel_admin: true` in `config.yaml`).

2. **No tokens in the frontend.**
   `SUPERVISOR_TOKEN` is read only in `app/lib/ha.js` and used only
   server-side against `http://supervisor/core/api`,
   `http://supervisor/addons/self/info` and `ws://supervisor/core/websocket`.
   It must **never** reach the browser — not in HTML, not in JSON, not in a
   cookie, not in a URL.

3. **Ingress-only.**
   `app/server.js` rejects every connection that does not originate from
   `172.30.32.2`. No `ports:` are declared in `config.yaml`, and CI fails the
   build if any appear. The `ARNE_DEV_ALLOW_HOST=1` escape hatch exists only
   for development outside Home Assistant and must never be set in the add-on
   configuration.

4. **Input validation and CSP.**
   The frontend can only call `/api/*`. Service calls are validated in
   `app/lib/services.js` against both an allow-list of domains and services
   *and* the current dashboard model: an entity that is not displayed cannot
   be controlled. All frontend paths must be **relative** (`./styles/…`,
   `./js/…`, `./api/…`), or they break behind the Ingress proxy.

## Architecture

```
config.yaml          Add-on definition: ingress, panel, options and schema
build.yaml           Base images per architecture
Dockerfile, run.sh   Builds and starts the Node.js container
app/server.js        HTTP server: Ingress lock, static files, /api/*
app/lib/config.js    Reads /data/options.json
app/lib/log.js       Log levels matching bashio
app/lib/ha.js        The ONLY module that knows SUPERVISOR_TOKEN (REST + WS)
app/lib/model.js     Builds the room/entity model and applies filtering
app/lib/services.js  Allow-list and validation of service calls
app/lib/lovelace.js  Creates and removes the mobile dashboard
app/public/          Frontend — plain ES modules, no build step
```

Data flow: Home Assistant → WebSocket → `model` → SSE (`/api/events`) →
browser. The browser polls `/api/states` every 4 seconds if SSE drops.

## Conventions

- **No build step in the frontend.** Plain ES modules, no bundler, no external
  CDNs — the Content-Security-Policy does not permit them.
- **No new npm dependencies** unless genuinely necessary. Currently only `ws`.
- **Code, comments, logs and documentation in English.** UI strings are
  currently Danish; keep them in the frontend only, so they can be extracted
  for translation later.
- **Never hard-code entity IDs, room names or device names.** Anything
  specific to one home must be configurable through `options` in
  `config.yaml`, so the add-on works in other people's setups.
- Bump `version` in `config.yaml` and add an entry to `CHANGELOG.md` for every
  functional change.

## Adding a feature

1. Does the frontend need to call something new? Add an endpoint in
   `server.js` and validate the input server-side — never in the browser only.
2. Does a new service need to be callable? Add it to `ALLOWED` in
   `app/lib/services.js`, and add field validation to `FIELDS`.
3. Does something need a toggle? Add it to both `options` and `schema` in
   `config.yaml` *and* to `DEFAULTS` in `app/lib/config.js`. CI checks that
   `options` and `schema` stay in sync.

## Testing without Home Assistant

See "Development without Home Assistant" in `DOCS.md`.
