# Changelog

All notable changes to this add-on are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1]

### Added

- Add-on icon and logo

### Changed

- Dashboard heading now reads "Mit Hjem"

## [0.1.0]

First release.

### Added

- Dashboard served through Ingress, with nothing written to `/config/www/`
- Rooms and entities discovered dynamically from Home Assistant's area, device
  and entity registries
- Filtering of domains, name patterns and areas through the add-on
  configuration, so the add-on is not tied to a single installation
- Live updates over the Home Assistant WebSocket API, pushed to the browser as
  Server-Sent Events, with 4-second polling as a fallback
- Allow-list validated control of lights, switches and similar entities
- `create_lovelace_dashboard` option that creates and removes a Lovelace
  dashboard with an iframe card targeting the add-on's Ingress URL
- Reference frontend demonstrating the full chain, ready to build on
