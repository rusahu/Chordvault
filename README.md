<p align="center">
  <img src="docs/logo.svg" alt="ChordVault" width="80" height="80">
</p>

<h1 align="center">ChordVault</h1>

<p align="center">A self-hosted chord sheet web app for musicians.</p> Store, transpose, and perform your chord sheets from any device on your local network.

![Node.js](https://img.shields.io/badge/Node.js-26-green) ![SQLite](https://img.shields.io/badge/Database-SQLite-blue) ![Docker](https://img.shields.io/badge/Docker-Ready-blue) ![License](https://img.shields.io/badge/License-AGPL--3.0-blue)

**[Try the live demo](https://demochordvault.rudysam.com)**: log in as `demo` / `demopass123` (resets every 6 hours)

## Why ChordVault?

**For self-hosters.** Ridiculously lightweight.
- Your entire library lives in a single SQLite file. No database server, no config, just one file you can back up or move.
- Chord parsing, transposition, and Nashville numbers all run in the browser via ChordSheetJS. The server just does light reads and writes.
- Zero server background workers, minimal CPU and RAM. Runs happily on a Raspberry Pi, an old laptop, or whatever you have lying around.
- One Docker command to deploy. Your data stays on your hardware.

**For worship leaders & admins.** Keep your team organized.
- Invite-only registration with one-time codes. No open signups, no strangers.
- Tag songs (worship, praise, hymn, opener, closer, communion...) and track BPM to build balanced setlists fast.
- Community corrections let anyone fix wrong chords. You review and approve before anything changes.
- Admin dashboard to manage users, review corrections, and keep the library clean.
- Role system (owner/admin/user) gives you control without micromanaging.

**For musicians.** Paste chords and start playing.
- Accepts any format: ChordPro, chords-over-lyrics, Ultimate Guitar. Auto-detected and converted.
- Transpose on the fly, switch to Nashville numbers, link YouTube videos for reference.
- Swipe through setlists during rehearsal with one hand. Side taps, swipe gestures, or arrow keys.
- Adjust font size, hide distractions, go fullscreen. Whatever helps you focus on the music.
- Download your library once and read songs or play saved setlists without an internet connection.

![ChordVault: setlist playback](docs/screenshots/setlist-play.png)

<details>
<summary>More screenshots</summary>

#### Playing a setlist

| Desktop (light) | Tablet |
| --- | --- |
| ![Setlist playback on desktop in light mode](docs/screenshots/setlist-play-light.png) | ![Setlist playback on a portrait tablet with the bottom dock](docs/screenshots/tablet-setlist-play.png) |

#### Reading a song

| Dark | Light | Phone |
| --- | --- | --- |
| ![Song view in dark mode](docs/screenshots/song-view.png) | ![Song view in light mode](docs/screenshots/song-view-light.png) | ![Song view at phone width](docs/screenshots/mobile-song-view.png) |

#### Building the library

| Songs | Setlists | Editor |
| --- | --- | --- |
| ![Browse songs](docs/screenshots/browse.png) | ![Setlists page](docs/screenshots/setlists.png) | ![Song editor with live preview](docs/screenshots/song-editor.png) |

</details>

## Offline playback

In **Settings**, turn on **Keep my library offline** and wait for the song count and **Last downloaded** time. This saves public songs, your private songs, all their accessible versions and your own saved setlists on that device. Installing ChordVault from your browser or adding it to your home screen is optional.

You can browse, search, transpose, play setlists and export PDFs offline. Editing, saving and importing need a connection. Downloads refresh while the app is open and online, with automatic refresh paused during playback or unsaved editing. Use **Refresh now** before a rehearsal if you want to check for changes immediately.

Offline access needs HTTPS (or localhost). The app and fonts take about 22 MB before song data. Signing out or turning the option off removes the downloaded library; clearing browser data can remove it too. Check the download status before relying on it, and refresh occasionally so deleted or newly private songs are reflected. An app update waits until all ChordVault tabs and app windows are closed.

## Features

### Songs & Chords
- **Rich chord editor:** CodeMirror 6 with ChordPro syntax highlighting (chords, sections, and directives each colored distinctly) + live preview side-by-side on desktop, tabbed on mobile
- **Advanced search:** find songs by title, artist, or **lyrics** using SQLite FTS5 (full-text search). Powered by a `trigram` tokenizer for excellent CJK (Chinese, Japanese, Korean) support. Search your own library on the "My Songs" page or browse public songs.
- **Multi-format input:** paste ChordPro, chords-over-lyrics, or Ultimate Guitar. Auto-detected on save.
- **OCR (image/PDF → chord sheet):** snap a photo, pick an image, or upload a PDF. Gemini 4 Hydrogen extracts the text by default, then you review the result and use conversational refinement to fix any mistakes before saving (e.g. "move the G chord to the next word", "verse 2 should be Am not Em"). Choose your preferred Gemini model in Settings or per-extraction in the OCR modal. Works with CJK languages (Chinese, Japanese, Korean) and other non-Latin scripts.
- **Key picker:** tap the current key to see all 12 keys, tap any key to transpose instantly
- **Number notation:** toggle to convert chords to numbers (1, 4, 5), independent of key
- **Song versioning:** multiple arrangements per song, each optionally linked to a YouTube video
- **YouTube link:** attach a YouTube URL to any song or version, opens in a new tab
- **BPM & tags:** track tempo and categorize with preset tags (worship, praise, hymn, opener, closer, etc.)
- **Song language:** required on every song, searchable ISO 639-1 dropdown with preferred languages pinned at top. Filter songs by language on the browse page.
- **Public/private songs:** toggle visibility per song. Private songs are only visible to you and admins
- **Browse without an account:** all public songs and public setlists are readable by anyone

### Setlists & Display
- **Build setlists:** ordered song lists with per-song key transpositions and session-level display overrides.
- **Local browser setlists:** no account needed, stored in your browser
- **Swipe playback:** swipe, tap side buttons, or use keyboard to navigate between songs. Desktop keeps every control in one top bar; tablets and phones move key, text size, Fit and Prev/Next into a thumb-reach dock at the bottom. Key transpositions can be saved online or locally.
- **PDF export:** export a single song or an entire setlist with selectable text on a white page, black lyrics, and larger brick-red chords. Embedded regular and semibold fonts preserve Chinese text, and long titles wrap above the metadata. Shrinks long songs toward one page when possible; keeps the requested size if they still need multiple pages.
- **Settings panel:** global defaults (number notation, hide YouTube, multi-column, font size) with session-level per-song overrides
- **Multi-column layout:** split long chord sheets into columns for landscape or wide screens
- **Font size A-/A+ & Auto-Fit:** adjustable font scale with reset, or fit font and columns to the available screen space. Song view remembers manual font changes and the size chosen when the whole song fits. If scrolling is still needed, Fit reduces it for this song without changing your saved size. Playback's per-song font and Fit overrides last for the current session. Chords are slightly larger than lyrics.
- **Inline editing:** fix chords mid-session, save to the entry or as a new version

### Admin & Team
- **Invite-only registration:** generate one-time codes, no open signups
- **Community corrections:** anyone can submit fixes, owners and admins review
- **Role system:** owner / admin / user with scoped permissions
- **Admin panel:** manage users, review corrections, bulk import (up to 500 songs)

## Technical
- **React + TypeScript frontend:** built with Vite, using Mantine core, hooks, form, modals and notifications for shared controls and UI behavior, with Tabler icons
- **Light and dark themes:** warm paper in light mode and warm charcoal in dark, with brick-red chords and branding throughout
- **Node.js + Express backend:** modular API with robust validation and rate limiting
- **CodeMirror 6 editor:** ChordPro syntax highlighting, bracket matching, dark/light theme, live preview pane
- **Single-file database:** SQLite via better-sqlite3 with WAL mode, no external DB server
- **CI/CD:** GitHub Actions checks lint, types, unit tests, browser smoke tests, and Docker build/startup on PRs targeting main and pushes to main
- **Lightweight:** minimal CPU/RAM, runs on a Raspberry Pi

## Quick Start

### Docker (recommended)

1. Create a `docker-compose.yml`:

```yaml
services:
  chordvault:
    image: ghcr.io/rusahu/chordvault:latest
    container_name: chordvault
    ports:
      - "3100:3100"
    volumes:
      - ./data:/app/data
    environment:
      - JWT_SECRET=${JWT_SECRET:?Set JWT_SECRET}
      - BETTER_AUTH_SECRET=${BETTER_AUTH_SECRET:?Set BETTER_AUTH_SECRET}
      - BETTER_AUTH_URL=http://localhost:3100
    restart: unless-stopped
```

2. Set both secrets in a private `.env` file beside the Compose file. Generate each separately with `openssl rand -hex 32`. For an existing installation, first follow [Upgrading accounts](#upgrading-accounts). Then start the service.

```bash
docker compose up -d
```

Open `http://localhost:3100` and register your first account.

Your database lives in `./data/chordvault.db`. Back up this directory to preserve your library.

To update:

```bash
docker compose pull
docker compose up -d
```

### Build from source (Docker)

```bash
git clone https://github.com/rusahu/chordvault.git
cd chordvault
cp .env.example .env
# Set separate random values for JWT_SECRET and BETTER_AUTH_SECRET
docker compose up -d
```

### Build from source

Requires Node.js 26 or newer. The Docker image and CI use Node.js 26.

```bash
git clone https://github.com/rusahu/chordvault.git
cd chordvault
npm install
cd frontend && npm install && npm run build && cd ..
cp .env.example .env
# Set separate random values for JWT_SECRET and BETTER_AUTH_SECRET
node server.js
```

> **Note:** `better-sqlite3` requires build tools (`python3`, `make`, `g++`). On macOS these come with Xcode CLI tools. On Ubuntu: `sudo apt install python3 make g++`.

### Development

```bash
# Set BETTER_AUTH_URL=http://localhost:5173 in .env for development
npm run dev   # Starts backend + Vite dev server with hot reload
```

**Run checks:**

```bash
npm run lint                    # Lint backend and shared modules
npm test                        # Run backend tests
npm --prefix frontend run lint  # Lint frontend
npm --prefix frontend test      # Run frontend unit tests (Vitest)
npm run format                  # Format backend and shared files
npm --prefix frontend run build # Typecheck and build frontend
node test/smoke.js           # Playwright smoke test (requires running server)
```

A pre-commit hook (via Husky) automatically runs lint on staged files, TypeScript typecheck, and frontend unit tests before every commit.

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `JWT_SECRET` | required | Existing Gemini encryption secret. Keep it unchanged on upgrade. |
| `BETTER_AUTH_SECRET` | required | Independent random secret of at least 32 characters |
| `BETTER_AUTH_URL` | `http://localhost:3100` | Exact origin users visit, including the port if needed |
| `AUTH_PASSWORD_ENABLED` | `true` | Enable username and password sign-in |
| `AUTH_GOOGLE_ENABLED` | `false` | Enable Google sign-in |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | Google web client credentials, required when Google sign-in is on |
| `MCP_ENABLED` | `false` | Enable the Streamable HTTP endpoint and OAuth provider |
| `MCP_ALLOWED_ORIGIN` | application origin | If set, must match the origin of `BETTER_AUTH_URL` |
| `PORT` | `3100` | Port the server listens on |
| `TURNSTILE_SITE_KEY` | *(optional)* | Cloudflare Turnstile site key. Enables bot protection on registration and invite redemption |
| `TURNSTILE_SECRET_KEY` | *(optional)* | Cloudflare Turnstile secret key (pair with `TURNSTILE_SITE_KEY`) |

> **Registration** is disabled by default on fresh installs. The first user to register becomes the owner. After that, the owner enables registration from the admin panel or generates invite codes.

> **Gemini API key** for Smart OCR is configured per-user in Settings (not an env var). Keys are stored AES-256-GCM encrypted, derived from `JWT_SECRET`. Users can also customize the OCR prompt and default Gemini model from Settings.

## Upgrading accounts

1. Finish any pending edits and close old tabs. Stop writes, back up the whole data directory and the existing environment file, and keep the previous image. Use a consistent SQLite backup or stop the service before copying its files. Rehearse on a copy first.
2. Keep `JWT_SECRET` unchanged so stored Gemini keys still decrypt. Generate a separate `BETTER_AUTH_SECRET` with `openssl rand -hex 32`. Keep it stable and back it up with the database. Changing it can invalidate sessions and make encrypted provider credentials unreadable.
3. Start with password sign-in enabled and MCP off. Existing users sign in with their exact username and password once. With password-only login, enter an email to finish enrollment. For dual login, enable Google first and choose **Link Google** during enrollment. Your songs, setlists, role and settings keep their existing account ID. You can change your display name in **Settings → Public profile**.
4. For Google, create a web client with the exact redirect URI `https://music.example.org/api/auth/callback/google`, replacing the origin with your own. Set both Google credentials and enable Google sign-in. An already enrolled password user can link Google in Settings using the same verified email. Never register a second account to migrate a library.
5. Before turning off passwords, every active account including the owner must sign out and sign back in with Google. Check the library and Google sign-in status in Settings. The server refuses Google-only startup while accounts are pending. If it refuses, restore password sign-in and restart. Keep an owner recovery method and a tested backup. Re-enabling passwords helps only accounts with a password.
6. To roll back, stop writes and restore the previous image, matching database backup and environment together. Changes made after that backup will need reconciliation. Never start the previous version against a migrated database.

Browser sessions use HttpOnly cookies. Reload and sign in again when a session expires. For browser writes, send the matching Origin and the session ID from `GET /api/auth/session` in `X-ChordVault-Session`. Old bearer JWTs no longer work. Move scripts to the MCP tools below. MCP credentials work only on `/mcp`.

## Connecting an assistant

Set `BETTER_AUTH_URL` to the public HTTPS origin, enable `MCP_ENABLED`, restart and open **Settings → Integrations**. Open **Setup guides** and expand **Codex**, **Claude Code**, **Claude.ai** or **Other MCP clients** for setup instructions using this server’s endpoint. Local HTTP is allowed on localhost and 127.0.0.1 for development. Forward the original host through your reverse proxy, including the discovery paths under `/.well-known/`. Restrict direct access to the backend port. Demo mode disables MCP.

### OAuth

Add the MCP endpoint to your assistant and start the connection there. Clients that support dynamic client registration (DCR) register automatically. No owner action is needed. Sign in to ChordVault, check the app name and callback destination, and approve only the permissions you need. Names are supplied by the app. Decline unexpected requests. Select **Stay connected until I disconnect** to let the app renew access even after long periods of inactivity. Leave it unchecked for a one-hour access token without renewal. Disconnect an app in Settings → Integrations at any time. Older approvals keep their original deadline until you authorize the app again.

- **Codex**. Add the server URL to the TOML example below, omit `bearer_token_env_var` and run `codex mcp login chordvault`.
- **Claude Code**. Add the HTTP server to a trusted project's configuration as shown below, omit `headers` and authenticate through `/mcp`.
- **Claude.ai**. In [Connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), add a custom connector with the public HTTPS endpoint. Choose OAuth and Automatic registration (DCR).
- **Other clients**. Use Streamable HTTP, OAuth discovery, dynamic registration, authorization code with S256 PKCE and the MCP endpoint as the resource.

An assistant may ask to store its credentials in your operating system’s keychain. Only approve prompts for connections you started. Manage authorized apps under **Settings → Integrations → OAuth**. Disconnecting one app revokes its access and refresh tokens for your account. Existing registered clients can continue to use their original IDs and callbacks.

With MCP enabled the authorization server advertises a rate-limited public registration endpoint. Registration alone grants no library access. The server accepts HTTPS or native loopback HTTP callbacks, limits the client to this instance’s MCP resource, and requires explicit consent. Use a separate client registration for each app.

### Personal access tokens

Use a separate token per client. Read access is selected by default. Add Write for private edits and Publish for public changes, independently for songs and setlists. Creating setlists with songs also needs song read access. Tokens expire after 90 days by default. Choose a duration in days, calendar months or years, or select **Never** to keep the token valid until you revoke it. Copy the secret once into a secret manager. Have it populate `CHORDVAULT_TOKEN` in your client environment. Never put the secret in a URL, prompt, repository or shell history.

For [Codex](https://developers.openai.com/codex/mcp/), use this configuration in your local `config.toml`.

```toml
[mcp_servers.chordvault]
url = "https://music.example.org/mcp"
bearer_token_env_var = "CHORDVAULT_TOKEN"
```

For [Claude Code](https://code.claude.com/docs/en/mcp), use environment expansion in a trusted project's `.mcp.json`.

```json
{
  "mcpServers": {
    "chordvault": {
      "type": "http",
      "url": "https://music.example.org/mcp",
      "headers": { "Authorization": "Bearer ${CHORDVAULT_TOKEN}" }
    }
  }
}
```

**Other MCP clients.** Use Streamable HTTP with the displayed endpoint. Enter a personal token in the client’s bearer token field or configure an `Authorization: Bearer <YOUR_TOKEN>` header using its secure credential settings.

**Working with the library.** Ask the assistant to find a song, create a private arrangement, or build a dated setlist with each occurrence in the right key. Read the latest revision before an edit or copy. On `REVISION_CONFLICT`, reread and reconcile changes. Give each write a new UUID in `idempotency_key`. Retry an interrupted write with the identical arguments and UUID within 24 hours. External edits follow the usual offline refresh schedule. Use **Refresh now** before going offline. MCP cannot permanently delete a song or setlist, or use administrator privileges to edit another account's library.

**Access management.** Rotate tokens by creating a replacement, testing it and revoking the old token. Use **Disconnect** in ChordVault to revoke hosted access. Removing a connector in the client alone may leave access active. Disabling MCP blocks calls but still allows revocation. For 401 check expiry and credentials, for 403 check the configured origin and permissions, and for 429 wait for the rate limit to reset.

## Reverse Proxy

If you're running this behind a reverse proxy (Caddy, Nginx, Traefik), point your subdomain to port 3100. Example Caddy config:

```
chords.example.com {
  reverse_proxy localhost:3100
}
```

## Project Structure

```
server.js       Express entrypoint
lib/            Backend modules (db, auth, validation, constants, errors)
shared/         Browser-safe key definitions, languages and public limits
routes/         API route handlers
frontend/       React + TypeScript SPA (Vite)
public/         Built frontend assets
test/           Backend tests and browser/container smoke checks
scripts/        Dev tooling (seed data, screenshots)
docs/           Contributor guide, screenshots
```

## Reference

<details>
<summary><strong>Usage Guide</strong></summary>

### Getting Started
1. **Browse without an account** public songs and public setlists are accessible immediately. You can also build local setlists stored in your browser.
2. **Register** from the login screen (or use an invite code if registration is closed) to create and edit songs, submit corrections, and create server-synced setlists.
3. **Add a song** click **+ New Song**, paste lyrics in any supported format, and save

### Viewing Songs
1. Open any song to see rendered chords. Tap the key (e.g. "G") to expand a picker with all 12 keys, then tap any to transpose instantly.
2. Toggle **123** to convert chords to numbers (1, 4, 5). Toggle **||** for multi-column layout. Use **A-/A+** to adjust font size. **Fit** auto-sizes font and columns for your screen.
3. Add a YouTube URL when editing a song. A link appears in the song view metadata row.

### Setlists
1. Go to **Setlists** tab, create a setlist, and add songs from your library.
2. Click a song entry to jump to it in playback. Drag its handle to reorder on desktop or touchscreen.
3. Hit **Play** and swipe left/right (or use arrow keys) to navigate between songs.
4. The **settings panel** (⚙) sets defaults for all songs in the current playback: number notation, hide YouTube, columns and font size. Font size is saved in your browser; the other presentation defaults reset in a new playback session.
5. The **per-song toolbar** lets you override key, number, columns and font for individual songs. Dashed control outlines mark presentation overrides. Font and column overrides last for the current playback session; save a key separately online or locally when you want to keep it.

</details>

<details>
<summary><strong>Supported Formats</strong></summary>

Songs are stored internally as [ChordPro](https://www.chordpro.org/), but you can paste any of these formats and they'll be auto-detected and converted:

**ChordPro:**
```
{title: Let It Be}
{key: C}
[C]When I find myself in [G]times of trouble
```

**Chords Over Lyrics:**
```
C                G
When I find myself in times of trouble
```

**Ultimate Guitar:**
```
[Verse]
C                G
When I find myself in times of trouble
```

**Image or PDF (via OCR):** Use the "Import from image or PDF" button in the song editor to extract text from a photo or PDF of a chord sheet. After extraction, use the built-in chat to refine the result: describe what's wrong and Gemini will fix it. Requires a Gemini API key (configured in Settings). Max file size: 18MB.

A live format badge in the editor shows which format was detected. The editor itself is CodeMirror 6 with ChordPro syntax highlighting, and the right pane shows a live rendered preview that updates as you type.

</details>

<details>
<summary><strong>Keyboard Shortcuts</strong></summary>

### Song View

| Key | Action |
|-----|--------|
| `↑` / `+` | Transpose up |
| `↓` / `-` | Transpose down |
| `0` | Reset transpose |
| `N` | Toggle number notation |

### Setlist Playback

| Key | Action |
|-----|--------|
| `←` / `→` | Previous / next song |
| `↑` / `↓` | Transpose up / down |
| `N` | Toggle number notation |
| `E` | Open inline editor |
| `Esc` | Exit editor or playback |

</details>

<details>
<summary><strong>API Reference</strong></summary>

### Auth

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/auth/config` | No | Check registration and invite status |
| POST | `/api/auth/register` | No | Create account |
| POST | `/api/auth/login` | No | Sign in |
| POST | `/api/auth/redeem-invite` | No | Register with an invite code |
| PUT | `/api/auth/password` | Yes | Change password |

### Songs

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/songs` | Yes | List your songs (`?q=`, `?language=`, `?tags=`, `?page=`, `?limit=`) |
| GET | `/api/songs/public` | No | Browse public songs (`?q=`, `?language=`, `?tags=`, `?page=`, `?limit=`) |
| GET | `/api/users/:username/songs` | No | Public songs by username (`?page=`, `?limit=`) |
| GET | `/api/songs/:id` | Optional | Get song (public or your own) |
| POST | `/api/songs` | Yes | Create song |
| POST | `/api/songs/import` | Yes | Bulk import songs (max 500) |
| PUT | `/api/songs/:id` | Yes | Update your song |
| DELETE | `/api/songs/:id` | Yes | Delete your song |

### Song Versioning

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/songs/:id/version` | Yes | Create new version of a song |
| GET | `/api/songs/:id/versions` | Optional | Get all versions of a song (own + public) |

### Community Corrections

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/songs/:id/correction` | Yes | Submit a correction for review |
| GET | `/api/songs/:id/corrections` | Yes | Get pending corrections (owner/admin) |
| PUT | `/api/corrections/:id/approve` | Yes | Approve correction (owner/admin) |
| DELETE | `/api/corrections/:id` | Yes | Reject correction (owner/admin) |

### Setlists

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/setlists` | Yes | List your setlists (`?q=`, `?date_from=`, `?date_to=`, `?page=`, `?limit=`) |
| POST | `/api/setlists` | Yes | Create setlist |
| GET | `/api/setlists/public` | No | Browse public setlists (`?q=`, `?date_from=`, `?date_to=`, `?page=`, `?limit=`) |
| GET | `/api/setlists/public/:id` | No | View a public setlist |
| GET | `/api/setlists/:id` | Yes | Get setlist with entries |
| PUT | `/api/setlists/:id` | Yes | Update setlist (name, visibility, date) |
| DELETE | `/api/setlists/:id` | Yes | Delete setlist |

### Setlist Entries

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/setlists/:id/songs` | Yes | Add song to setlist |
| PUT | `/api/setlists/:setlistId/entries/:entryId` | Yes | Update entry settings |
| DELETE | `/api/setlists/:setlistId/entries/:entryId` | Yes | Remove entry |
| PUT | `/api/setlists/:id/reorder` | Yes | Reorder entries |

### OCR

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/ocr/gemini` | Yes | Extract text from image/PDF via Gemini |
| POST | `/api/ocr/gemini/refine` | Yes | Refine OCR result via multi-turn conversation |

### Settings

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/settings/gemini-key` | Yes | Check if Gemini key is set |
| PUT | `/api/settings/gemini-key` | Yes | Save encrypted Gemini API key |
| DELETE | `/api/settings/gemini-key` | Yes | Remove Gemini API key |
| GET | `/api/settings/ocr-prompt` | Yes | Get custom OCR prompt (or null) + default |
| PUT | `/api/settings/ocr-prompt` | Yes | Save custom OCR prompt |
| DELETE | `/api/settings/ocr-prompt` | Yes | Reset to default OCR prompt |
| GET | `/api/settings/ocr-model` | Yes | Get preferred model + available models |
| PUT | `/api/settings/ocr-model` | Yes | Save default OCR model preference |
| GET | `/api/settings/languages` | Yes | Get preferred languages |
| PUT | `/api/settings/languages` | Yes | Save preferred languages |

### Admin

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/admin/stats` | Admin | Dashboard stats |
| GET | `/api/admin/users` | Admin | User list |
| POST | `/api/admin/users` | Admin | Create user directly |
| PUT | `/api/admin/users/:id/role` | Admin | Change role |
| PUT | `/api/admin/users/:id/disabled` | Admin | Enable/disable user |
| PUT | `/api/admin/users/:id/password` | Admin | Reset user password |
| DELETE | `/api/admin/users/:id` | Admin | Delete user + cascade |
| DELETE | `/api/admin/songs/:id` | Admin | Delete any song |
| GET | `/api/admin/corrections` | Admin | List all pending corrections |
| POST | `/api/admin/invites` | Admin | Generate invite code |
| GET | `/api/admin/invites` | Admin | List invites |
| DELETE | `/api/admin/invites/:id` | Admin | Revoke unused invite |
| GET | `/api/admin/config` | Admin | Get registration configuration |
| PUT | `/api/admin/config` | Admin | Update registration configuration |

</details>

<details>
<summary><strong>Security</strong></summary>

### Rate Limiting

All `/api/` routes are covered by IP-based rate limiting using express-rate-limit. New routes receive the general limits automatically.

| Scope | Limit | Window |
|-------|-------|--------|
| Writes (POST/PUT/DELETE) | 50 requests | 1 minute |
| Authenticated reads | 200 requests | 1 minute |
| Unauthenticated reads (sustained) | 60 requests | 1 minute |
| Unauthenticated reads (burst) | 10 requests | 5 seconds |
| Login | 15 requests | 15 minutes |
| Register / redeem invite (combined) | 5 requests | 1 hour |
| Song ZIP export | 5 requests | 1 minute |

Public reads must pass both the burst and sustained limits. Only valid sessions for enabled users receive the authenticated allowance. Login, registration/invite redemption and export have dedicated limits and do not consume the general quotas.

Counters reset at the end of each client window and on server restart. They are held in memory per server process; IPv6 addresses share a quota within the library's default /56 subnet. Rate limiting is bypassed in development and test mode.

### Input Validation

Server validators live in `lib/validation.js`. Public limits are shared with the frontend; server-only limits remain in `lib/constants.js`:

- IDs must be positive safe integers; malformed values are rejected
- Username length: 3 to 50 characters
- Content size: 100KB max on create, update, version, and correction
- Setlist name: max 200 characters
- Setlist reorder array capped at 1000 entries
- Target keys must be valid supported key names
- BPM: 1 to 300
- Dates must be real calendar dates in YYYY-MM-DD format
- Invalid page/limit values return HTTP 400

### XSS Protection

- All user-supplied values escaped via `escHtml()` before rendering
- Helmet security headers with Content Security Policy

### Authorization

- Editing or deleting a song requires ownership or an admin role
- Signed-in users can create versions of public songs; private songs remain restricted
- Version history filtered by status (pending corrections hidden from public)
- Community corrections require owner or admin review to approve/reject

### Known Limitations (accepted for self-hosted)

| Limitation | Reason |
|------------|--------|
| CSP allows `unsafe-inline` | Required for SPA inline styles |

</details>

## Contributing

See [CONTRIBUTING.md](docs/CONTRIBUTING.md) for setup instructions, coding conventions, and PR process.

## License

[AGPL-3.0](LICENSE)
