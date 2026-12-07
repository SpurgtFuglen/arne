# Arne — Home Assistant Add-on

[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](arne/CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![CI](https://github.com/SpurgtFuglen/arne/actions/workflows/ci.yml/badge.svg)](https://github.com/SpurgtFuglen/arne/actions/workflows/ci.yml)

![Supports aarch64](https://img.shields.io/badge/aarch64-yes-green.svg)
![Supports amd64](https://img.shields.io/badge/amd64-yes-green.svg)
![Supports armv7](https://img.shields.io/badge/armv7-yes-green.svg)

A custom home dashboard that the add-on serves itself and exposes through
Home Assistant Ingress. Nothing is written to `/config/www/`, so the dashboard
is never reachable without logging in to Home Assistant first.

<p align="center">
  <img src="images/dashboard-desktop.png" alt="Dashboard on a desktop browser in light mode" width="700">
</p>

## Why an add-on instead of `/config/www/`

A dashboard placed in `/config/www/` is served from `/local/…` **without
authentication**. That is by design in Home Assistant, and it is easy to
forget: if your instance is reachable from the internet — through a tunnel, a
reverse proxy, or a forwarded port — anyone with the URL can fetch those files,
read your JavaScript, and see how your home is laid out.

Arne takes the other route. It serves its own files from a Node.js server
inside the add-on container and renders them through Home Assistant's Ingress
proxy. The server opens no ports and refuses any connection that does not come
from Ingress, so the dashboard inherits Home Assistant's own authentication.

## Features

- **Rooms and devices are discovered, not configured.** Areas, devices and
  entities are read from Home Assistant's registries at startup. No entity IDs
  are hard-coded anywhere in the add-on.
- **Filtering belongs to the user.** Which domains to include, which name
  patterns to skip, which areas to leave out and in what order rooms appear are
  all add-on options — not code changes.
- **Live updates.** State changes arrive over Home Assistant's WebSocket API
  and are pushed to the browser over Server-Sent Events, with 4-second polling
  as an automatic fallback.
- **Automatic mobile dashboard.** Optionally creates a Lovelace dashboard
  containing an iframe card pointing at the add-on's own Ingress URL, so the
  view can be picked as the default dashboard in the companion app without
  editing YAML. Turning the option off removes the dashboard again.
- **Light and dark mode**, and a layout that adapts from phone to desktop.

<p align="center">
  <img src="images/dashboard-mobile.png" alt="Dashboard on a phone in dark mode" width="280">
</p>

## Installation

1. In Home Assistant, go to **Settings → Add-ons → Add-on Store**
   (button in the bottom-right corner)
2. Open the **⋮ menu** in the top-right corner and choose **Repositories**
3. Paste `https://github.com/SpurgtFuglen/arne`, click **ADD**, then **CLOSE**
4. Find **Arne** in the store, open it, and click **INSTALL**
5. When the install finishes, enable **Start on boot** and click **START**

The dashboard then appears in the sidebar as **Hjem**.

Full configuration reference: **[arne/DOCS.md](arne/DOCS.md)**.

## Security model

| Guarantee | How it is enforced |
| --- | --- |
| Nothing is publicly served | All files are served by the add-on; `/config/www/` is never written to |
| No tokens in the browser | `SUPERVISOR_TOKEN` is read in one server-side module and never leaves the process |
| No open ports | The add-on declares no `ports:`; a CI check fails the build if one is added |
| Ingress-only | The server rejects any client that is not the Ingress proxy (`172.30.32.2`) with HTTP 403 |
| Least privilege over the API | The browser can only call services on entities already shown on the dashboard, and only those services and fields on an explicit allow-list |
| No external resources | A strict Content-Security-Policy blocks third-party scripts, styles and connections |

## Project status

The add-on's backend — API proxy, filtering, live updates, service validation
and Lovelace management — is complete and covered by CI.

The frontend in `arne/app/public/` is deliberately a **simple reference view**.
It exists to prove the chain works end to end: that filtering produces the right
rooms, that controls reach Home Assistant, and that state changes come back
live. A richer interface is the next step.

The interface language is currently Danish. Internationalisation is on the
roadmap; until then, non-Danish users will see Danish labels in the UI, though
all configuration and documentation is in English.

## Repository layout

```
repository.yaml            Makes this repo a Home Assistant add-on repository
arne/
  config.yaml              Add-on definition: ingress, panel, options and schema
  build.yaml               Base images per architecture
  Dockerfile, run.sh       Builds and starts the Node.js container
  DOCS.md                  User documentation, shown in the add-on's Documentation tab
  CLAUDE.md                Architecture notes and the rules every change must follow
  app/
    server.js              HTTP server: Ingress lock, static files, /api/*
    lib/                   Supervisor client, model, filtering, allow-list, Lovelace
    public/                Frontend — plain ES modules, no build step
```

## Development

The backend can be run outside Home Assistant against a stub Supervisor. See
[arne/DOCS.md](arne/DOCS.md#development-without-home-assistant).

Contributions are welcome. Before changing anything, please read
[arne/CLAUDE.md](arne/CLAUDE.md) — it documents the four security guarantees
above and where each kind of change belongs.

## License

MIT — see [LICENSE](LICENSE).
