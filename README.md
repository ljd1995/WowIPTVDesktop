# WowIPTV Desktop

[简体中文](README.zh-CN.md)

A multi-source IPTV desktop player built with Wails v3 + Go + Vue 3 + TypeScript. Supports Xtream and M3U sources with live TV, VOD movies, series, EPG, search, favorites, history and more — with a glassy dark UI, bilingual support and 14 accent colors.

## Features

- **Multi-source management** — add, edit, switch and delete Xtream (player_api.php) or M3U (URL) sources; per-source SQLite cache so sources never pollute each other
- **Live TV** — categorized channel list with EPG timeline, click-to-play, auto reconnect (3 retries with backoff), adjustable sidebar width
- **VOD & Series** — categories, search, grid/banner layouts, detail pages with cast images (TMDB), watch progress and "continue watching"
- **EPG** — short EPG in channel list, dedicated full-screen EPG timeline page
- **Player** — ArtPlayer with mpegts.js (`.ts`/`.mkv`) and hls.js (`.m3u8`), playback speed (0.5–2x), auto next episode for series, VOD progress saving
- **Favorites / History / Recently Added** — dedicated pages, per-kind tabs, one-click clearing
- **Global search** — search live channels, movies and series
- **Settings** — language (中文 / English / follow system), 14 theme colors, default speed, auto-play next, TMDB API key, data clearing
- **Go proxy** — built-in `http_request` and image proxy to work around CORS restrictions
- **i18n** — zh-CN / en-US, built with vue-i18n

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Wails v3 (Go) + Vue 3 + TypeScript |
| UI | Tailwind CSS 4, Naive UI, dark glass design |
| State | Pinia |
| Routing | vue-router (hash history) |
| HTTP | ofetch, plus Go proxy for CORS |
| Storage | modernc.org/sqlite (pure Go, no CGO), data access layer in Go |
| Player | ArtPlayer + mpegts.js + hls.js |
| i18n | vue-i18n |

## Getting Started

### Prerequisites

- [Go](https://go.dev/) 1.25+
- [Node.js](https://nodejs.org/) 20+ and [pnpm](https://pnpm.io/)
- [Wails v3 CLI](https://v3.wails.io/getting-started/installation/) (`go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.3`)
- [Task](https://taskfile.dev/) (`go install github.com/go-task/task/v3/cmd/task@latest`) — used by the Wails build scripts

### Development

```bash
wails3 dev
```

The frontend hot-reloads on the Vite dev server, connected automatically to the app window.

### Build

```bash
wails3 build                  # production build (frontend + binary)
wails3 task bindings          # regenerate TS bindings after changing Go services
```

Outputs to `bin/`.

### Packaging

```bash
wails3 task package           # current OS installer (NSIS on Windows, .app/dmg on macOS, deb/rpm/appimage on Linux)
```

## Project Structure

```
internal/
├── db/           # SQLite bootstrap, schema, migrations and per-domain repositories
├── services/     # Wails-bound Go services (http proxy, data access, window, dialogs...)
frontend/
├── src/          # Vue app: api/, components/, composables/, i18n/, router/, stores/, types/, views/
├── bindings/     # auto-generated TS bindings (wails3 generate bindings)
└── dist/         # built frontend, embedded into the binary
main.go           # app entry: window options, service registration, single instance
```

## Disclaimer

This project is a client for IPTV streams. It does not host or provide any content. Please ensure you have the legal right to access any streams you configure, and comply with applicable laws and licensing terms.

## License

[MIT](LICENSE) © 2026 jack
