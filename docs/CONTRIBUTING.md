# Working on ChordVault

[Report a bug](https://github.com/rusahu/Chordvault/issues), [suggest an idea](https://github.com/rusahu/Chordvault/discussions/categories/ideas) or [ask a question](https://github.com/rusahu/Chordvault/discussions/categories/q-a). For a bug, include the version, browser, steps to reproduce and what you expected. Remove credentials and private songs from any examples.

Anyone can build and run the project locally. Only repository collaborators can open pull requests.

## Local development

Use the Node.js version in [`.nvmrc`](../.nvmrc) (currently 26), npm and OpenSSL. If the native SQLite package needs to compile, install Python, Make and a C++ compiler. Run these commands at the root of a fresh checkout.

```sh
npm ci
npm --prefix frontend ci
mkdir -p data
umask 077
openssl rand -hex 32 | sed 's/^/BETTER_AUTH_SECRET=/' > .env
echo 'BETTER_AUTH_URL=http://localhost:5173' >> .env
BIND_HOST=localhost npm run dev
```

Open `http://localhost:5173`. Vite proxies requests to Express on port 3100. Keep the browser origin in `.env` in sync if you change ports. Use a disposable library and keep the development server private. Development mode bypasses the normal browser API rate limits.

For a production build from source, stop both development servers. Run `npm --prefix frontend run build`, set `BETTER_AUTH_URL=http://localhost:3100` in `.env` and start Express with `BIND_HOST=127.0.0.1 npm start`. Express serves the compiled files from `public/`. For a Docker build, the [repository Compose file](../docker-compose.yml) builds from source with `docker compose up --build -d`. Change its port mapping to `127.0.0.1:3100:3100` before first startup and leave `BIND_HOST` unset inside Docker. See [self-hosting](SELF_HOSTING.md) for deployment and backups.

## Project structure

| Path | Responsibility |
| --- | --- |
| `server.js`, `routes/` | Express startup, browser endpoints, OAuth and MCP transport |
| `lib/` | SQLite schema and models, account services, validation, shared song and setlist operations |
| `lib/mcp/` | Tool registration, access checks, revisions and writes |
| `shared/` | Browser-safe keys, language data, scopes and limits |
| `frontend/src/` | React views, components, hooks, context, API client, chord rendering and styles |
| `public/` | Locales and generated production assets |
| `test/`, `scripts/` | Backend tests, browser checks, seed data and screenshots |

## Checks

Run the same core checks as [CI](../.github/workflows/ci.yml) from the repository root.

```sh
npm run lint
npm test
npm --prefix frontend run lint
npm --prefix frontend test
(cd frontend && npx tsc -b)
npm --prefix frontend run build
node test/offline-build.js
```

`npm run format:check` and `npm --prefix frontend run format:check` report formatting differences. The corresponding `format` and `lint:fix` commands **rewrite files**. Review their diffs before committing.

### Browser checks and screenshots

Build the frontend first. The integration and offline checks manage their own temporary servers and databases. Run them sequentially and avoid rebuilding during a check.

```sh
npx playwright install chromium
node test/integrations-smoke.js
node test/offline-smoke.js
```

For guest navigation, local setlists and the README screenshots, use a fresh sample library. In a separate terminal at the repository root, run the following. The one-time demo initialization enrolls the sample account so the screenshots can show the normal interface.

```sh
export NODE_ENV=test PORT=3108 BIND_HOST=127.0.0.1
export BETTER_AUTH_URL=http://127.0.0.1:3108
export DB_PATH="$(mktemp -d)/library.db"
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
node scripts/seed-data.mjs
DEMO_MODE=true node -e 'require("./lib/accounts").createAccounts().then(() => require("./lib/db").db.close())'
DEMO_MODE=false node server.js
```

In the original terminal, run the smoke test. Run the screenshot command only when refreshing the images in [`docs/screenshots/`](screenshots/).

```sh
BASE_URL=http://127.0.0.1:3108 node test/smoke.js
CV_SCREENSHOT_SONG_ID=1 CV_SCREENSHOT_SETLIST_ID=1 node scripts/generate-readme-screenshots.mjs
```

Stop the sample server with Ctrl+C and close that terminal to discard its environment. Use only disposable records. For a different port, change the server origin and port together, then pass `BASE_URL` to the smoke test and `CV_SCREENSHOT_BASE` to the capture script.

### Optional upgrade and image checks

Use a built checkout of the previous release for the upgrade test. The Docker check starts the locally built image in normal and demo modes and removes its own temporary containers and volumes.

```sh
CV_V1_ROOT=/path/to/built/v1.37.1 node test/upgrade-smoke.js
docker build -t chordvault:ci .
node test/docker-smoke.js
```

## Offline library development

The production build uses `vite-plugin-pwa` and Workbox for static assets only. API responses are never service-worker cached. Dexie stores one account's validated library snapshot in IndexedDB. Download replacement and metadata updates share a transaction. Account, epoch and request serial checks reject stale responses, including late failures.

`GET /api/offline-library` returns schema version 1 and a private ETag after authentication. It includes active public songs, the account's active private songs, prepared Chinese/pinyin search metadata and its own setlists with masked inaccessible entries. A 304 updates the last-checked time, not the last-downloaded time. Ordinary read views use `useLibraryRead`. Only network/timeouts/server failures fall back to the download. Permission and deletion responses invalidate a matching saved snapshot.

Service-worker activation uses the browser's normal waiting lifecycle. Do not add `skipWaiting`, `clientsClaim` or a reload-on-update handler. Playback must remain on its current app version until every old tab closes. The generated precache includes the current build's JS, CSS, locales, all CJK font subsets and PDF fonts. Stale assets from a warm build are excluded. Docker copies locales before the frontend build so its manifest matches local builds.

Offline downloads require a production build. After the browser checks above, you can also test WebKit, a large library and the layout matrix.

```bash
npx playwright install webkit
OFFLINE_BROWSER=webkit node test/offline-smoke.js
OFFLINE_SCALE=1 node test/offline-smoke.js
# Includes the existing smoke and layout matrix on a rate-limit-exempt fixture server
OFFLINE_REGRESSIONS=1 node test/offline-smoke.js
```

The offline smoke test starts and removes its own database/server on an unused port. Run it from the repository root with no other build modifying `public/`. The Chromium update test temporarily changes generated HTML/worker revisions, then restores them. `PLAYWRIGHT_CHANNEL=chrome` selects an installed Chrome. CI runs the core offline suite and checks the final Docker image's worker, manifest, locale, icon and PDF font alongside its existing startup checks.

Offline content is an explicitly downloaded local copy. Server permission changes cannot revoke a device that remains disconnected. Signing out clears the data. Never describe it as encrypted device storage. Browser storage can be evicted and persistence requests can be refused. The WebKit harness uses a temporary HTTPS proxy and stops that endpoint to test offline behavior, avoiding [Playwright #42775](https://github.com/microsoft/playwright/issues/42775). It needs the `openssl` command. WebKit automation does not replace a real iOS home-screen/airplane-mode check.

## Coding conventions

### Backend

- Keep route handlers focused. Use the router factories in `routes/` and the existing authentication middleware for access checks.
- Use prepared statements and wrap multi-step database updates in a transaction.
- Reuse validators from `lib/validation.js` and keep server-only limits in `lib/constants.js`.

### Frontend

- Use the existing React providers for accounts, localization and offline state. Follow the hash routes for songs and setlists.
- Keep shared TypeScript interfaces in `frontend/src/types/`. Use theme variables from `variables.css` and the existing Mantine components.

### Shared code
- `shared/` contains runtime-neutral music keys, language data and public limits.
- Node loads the synchronous `.mjs` helpers from CommonJS. Vite bundles them for the browser. Keep shared modules free of server/browser globals and top-level await.
- Frontend and backend adapters retain their own responsibilities, including backend-only German key acceptance and browser transposition.
- Docker copies shared sources into both the frontend build stage and final server image. Verify development imports as well as production builds when changing them.

### General
- Single quotes, 2-space indent, trailing commas (enforced by Prettier)
- No `any` types in TypeScript (warn level)
- Keep route handlers focused — extract validation and helpers

## Pull requests for collaborators

Create a focused branch from `main`. Include the version bump in both package manifests and lockfiles for a feature or bug fix. Run the checks above and verify affected flows with disposable data.

Describe the problem, the resulting behavior and the checks performed. Wait for `lint-and-build`, `smoke-test` and `docker-build` to pass before merging. The Docker check builds and tests the image without publishing or deploying it.
