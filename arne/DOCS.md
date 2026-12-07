# Arne

A custom home dashboard served by the add-on itself and rendered behind Home
Assistant's login through Ingress. Nothing is written to `/config/www/`, so the
dashboard cannot be reached without authenticating — even if your Home
Assistant instance is exposed to the internet through a tunnel, a reverse
proxy, or a forwarded port.

## Installation

1. Go to **Settings → Add-ons → Add-on Store** (button in the bottom-right corner)
2. Open the **⋮ menu** in the top-right corner and choose **Repositories**
3. Paste `https://github.com/SpurgtFuglen/arne`, click **ADD**, then **CLOSE**
4. Find **Arne** in the list, open it, and click **INSTALL**
5. When the install finishes, enable **Start on boot** and click **START**

The dashboard now appears in the sidebar as **Hjem**.

To run it as a local add-on instead, copy the `arne/` directory to
`/addons/arne/` on your Home Assistant host. It will show up in the add-on
store under **Local add-ons** after a reload.

## Configuration

Options live under **Settings → Add-ons → Arne → Configuration tab**.

| Option | Default | Description |
| --- | --- | --- |
| `create_lovelace_dashboard` | `true` | Creates a Lovelace dashboard for the mobile app. Turning it off deletes the dashboard again. |
| `dashboard_url_path` | `hjem-mobil` | URL path of the generated dashboard. Must contain a hyphen — Home Assistant requires it. |
| `dashboard_title` | `Hjem (Mobil)` | Title shown in the sidebar and in the companion app. |
| `included_domains` | lights, switches, sensors and more | Which entity domains may appear at all. |
| `excluded_entity_patterns` | `browser_mod`, `tesla`, `mower` | Entities whose ID or name contains any of these strings are hidden. Case-insensitive substring match. |
| `excluded_areas` | empty | Areas to leave out entirely. Accepts an area name or an area ID. |
| `area_order` | empty | Order in which rooms are displayed. Rooms not listed are sorted alphabetically after the listed ones. |
| `other_area_name` | `Øvrige` | Heading for entities that have no area assigned. |
| `include_diagnostic` | `false` | Include diagnostic and configuration entities — typically internal device temperatures, signal strengths and battery levels. |
| `include_hidden` | `false` | Include entities that are hidden in Home Assistant. |
| `log_level` | `info` | How much the add-on writes to its log. |

Changes take effect when the add-on is restarted.

### Example

```yaml
create_lovelace_dashboard: true
dashboard_url_path: hjem-mobil
dashboard_title: Hjem (Mobil)
included_domains:
  - light
  - switch
  - sensor
  - binary_sensor
excluded_entity_patterns:
  - browser_mod
  - tesla
  - _signal_strength
excluded_areas:
  - Garage
area_order:
  - Living room
  - Kitchen
  - Bathroom
  - Bedroom
other_area_name: Other
include_diagnostic: false
include_hidden: false
log_level: info
```

### A note on filtering

Prefer `include_diagnostic: false` over name patterns for hiding internal
device readings. Home Assistant already marks those entities as `diagnostic` in
its entity registry, so the option catches all of them — including the ones you
would not have thought to name. Keep `excluded_entity_patterns` for things that
genuinely need matching by name, such as a particular integration or vehicle.

Be aware that patterns match anywhere in the entity ID *and* the friendly name.
A pattern like `mower` will also hide an entity that happens to have the word in
its name for unrelated reasons.

## Automatic mobile dashboard

When `create_lovelace_dashboard` is enabled, the add-on does the following
every time it starts:

1. Looks up its own Ingress URL via `GET http://supervisor/addons/self/info`
2. Checks whether the dashboard already exists (`lovelace/dashboards/list`)
3. Creates it if not (`lovelace/dashboards/create`)
4. Saves a panel view containing an iframe card pointing at that Ingress URL
   (`lovelace/config/save`)

The result is a dashboard you can select as the **default dashboard** in the
Home Assistant companion app — no restart and no manual YAML.

In the app: **Settings → Companion app → Dashboards → Hjem (Mobil)**.

Disabling the option makes the add-on delete the dashboard on its next start
(`lovelace/dashboards/delete`). Dashboards you created yourself are never
touched; only the one at `dashboard_url_path` is managed.

> The Ingress URL can change if the add-on is reinstalled, which is why the
> iframe card is rewritten on every start.

## Security

- The add-on opens **no ports**. The server answers only requests from Home
  Assistant's Ingress proxy (`172.30.32.2`) and rejects everything else with
  HTTP 403.
- `SUPERVISOR_TOKEN` is used server-side only, in `app/lib/ha.js`. The browser
  never receives a token and can only talk to the add-on's own `/api/`.
- The browser can only control entities that are already displayed, and only
  through the services and fields on the allow-list in `app/lib/services.js`.
  Everything else is rejected with HTTP 403.
- Every response carries a strict Content-Security-Policy: no external scripts,
  no external connections, no embedding from foreign origins.

## Troubleshooting

**The panel is empty, or says no entities match the filters.**
The filters are too strict. Check `included_domains` and
`excluded_entity_patterns` — remember that patterns match substrings in both
entity IDs and friendly names.

**Entities appear under "Øvrige" instead of in a room.**
Those entities have no area assigned in Home Assistant. Assign one under
**Settings → Devices & services → Devices**, then restart the add-on.

**The status badge in the top-right says the view is polling.**
The live stream could not be established, so the dashboard falls back to
polling every 4 seconds. It still works. If it persists, check the add-on log.

**The status badge says there is no connection.**
The backend is not responding. Check **Settings → Add-ons → Arne → Log tab**.

**The mobile dashboard does not appear in the companion app.**
Fully close and reopen the app — it caches the list of dashboards.

## Development without Home Assistant

The backend can run locally against a stub Supervisor:

```bash
cd arne/app
npm ci
SUPERVISOR_TOKEN=test-token ARNE_DEV_ALLOW_HOST=1 node server.js
```

`ARNE_DEV_ALLOW_HOST=1` permits connections from `localhost` and exists only
for this purpose. It must never be set in the add-on configuration.

You also need to point the hostname `supervisor` at your stub server, for
example by adding `127.0.0.1 supervisor` to `/etc/hosts`. The stub must answer
`GET /addons/self/info`, `POST /core/api/services/…`, and serve a WebSocket at
`/core/websocket` that speaks Home Assistant's auth and command protocol.

## Project status

The frontend in `app/public/` is deliberately a **simple reference view**. It
proves that filtering, control and live updates work end to end. A richer
interface is the next step — see `CLAUDE.md` for the constraints it has to
stay within.
