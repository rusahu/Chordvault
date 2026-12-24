<p align="center">
  <img src="docs/logo.svg" alt="" width="72" height="72">
</p>

<h1 align="center">ChordVault</h1>

<p align="center">
  A self-hosted chord sheet library for musicians and worship teams.<br>
  Store, transpose, and perform your chord sheets from any device, online or offline.
</p>

<p align="center">
  <a href="https://github.com/rusahu/Chordvault/releases/latest"><img src="https://img.shields.io/github/v/release/rusahu/Chordvault?logo=github" alt="Latest release"></a>
  <a href="https://github.com/rusahu/Chordvault/actions/workflows/ci.yml"><img src="https://github.com/rusahu/Chordvault/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI on main"></a>
  <a href="docs/CONTRIBUTING.md#local-development"><img src="https://img.shields.io/badge/Node.js-26-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js 26"></a>
  <a href="docs/SELF_HOSTING.md#back-up-and-upgrade"><img src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&amp;logoColor=white" alt="SQLite"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&amp;logoColor=white" alt="Docker"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0%2B-blue" alt="AGPL-3.0 or later"></a>
</p>

<p align="center">
  <a href="https://demochordvault.rudysam.com"><strong>Try the demo</strong></a> ·
  <a href="#quick-start">Install with Docker</a> ·
  <a href="#guides">Documentation</a>
</p>

**Demo login** · Username `demo` · Password `demopass123`

Browse without signing in, or sign in to edit sample charts. The shared demo resets every six hours. Keep private material out of it. MCP and account management are disabled.

## Features

### Songs and editing

- Paste ChordPro, chords over lyrics or Ultimate Guitar text. Edit the source and check the live preview before saving.
- Search titles, artists and lyrics, including Chinese text and pinyin. Filter by language or tags.
- Save alternate arrangements, attach a YouTube link and track tempo. Suggest a correction for the song owner or an admin to review.

### Setlists and playback

- Build a local setlist without an account, or sign in to save and share setlists across devices. Repeat a song in a different key or edit its chart for one performance.
- Transpose, switch to Nashville numbers, adjust text size or fit a chart into columns. Move between songs with a swipe, tap or arrow key.
- [Download your library for offline playback](docs/USAGE.md#offline-playback) before rehearsal. Browse, search, transpose and export a song or setlist as a PDF without a connection.

### Team access and integrations

- Anyone can read public charts and setlists. Keep drafts private, invite team members with single-use codes or open registration from the admin panel.
- Import ChordPro files in bulk as an admin. Signed-in users can export accessible charts as a ZIP.
- [Connect an MCP assistant](docs/MCP.md) with OAuth or a personal access token. Ask it to find a song, save a private arrangement or build a setlist from your library.

<details>
<summary><strong>Screenshots</strong></summary>

**Edit a chart**

See the rendered chart as you type, or use **Move chords** to position a chord over the right syllable.

![ChordPro source alongside its live preview in the song editor](docs/screenshots/song-editor.png)

**Prepare a setlist**

Set the order and choose a key for each song without changing the library originals.

![Open setlist showing song order and key controls for each entry](docs/screenshots/setlist.png)

**Play on desktop**

Use **Fit** to arrange the chart in columns and the arrows to move between songs.

![Dark-mode setlist playback with two columns of chords and lyrics, key controls and song navigation](docs/screenshots/setlist-play.png)

**Play on a tablet**

Switch to number notation and keep navigation within reach at the bottom of the screen.

<p align="center">
  <img src="docs/screenshots/tablet-setlist-play.png" alt="Portrait tablet showing number notation and the playback controls along the bottom" width="480">
</p>

</details>

## Quick start

For a new installation on the computer running Docker, use Docker Compose and OpenSSL. **Already running ChordVault?** [Back up and upgrade your installation](docs/SELF_HOSTING.md#back-up-and-upgrade) before changing anything.

1. Create a new directory and generate a private sign-in secret.

   ```sh
   mkdir chordvault && cd chordvault
   umask 077
   mkdir data
   openssl rand -hex 32 | sed 's/^/BETTER_AUTH_SECRET=/' > .env
   ```

2. Save this as `compose.yaml` next to `.env`.

   ```yaml
   services:
     chordvault:
       image: ghcr.io/rusahu/chordvault:latest
       ports:
         - "127.0.0.1:3100:3100"
       volumes:
         - ./data:/app/data
       env_file: .env
       restart: unless-stopped
   ```

3. Run `docker compose up -d`. Open [localhost:3100](http://localhost:3100), choose **Sign in → Register** and create the first account. It becomes the owner. Registration then closes by default.

4. Choose **New Song**, paste a chart, fill in the title and language, and check **Public** before saving. Open **Setlists → New Setlist**, add the song and start playback. New setlists are [public by default](docs/USAGE.md#prepare-a-setlist).

This setup accepts connections only from the Docker host. To use a tablet, another computer or a hosted assistant, [configure HTTPS and the public address](docs/SELF_HOSTING.md#connect-other-devices). Keep `.env` and the `data` directory together when backing up.

## Guides

| To… | Start here |
| --- | --- |
| Move chords, change keys, play offline or print a setlist | [Musician’s guide](docs/USAGE.md) |
| Run a server, enable Google sign-in or restore a backup | [Self-hosting](docs/SELF_HOSTING.md) |
| Connect Codex, Claude or another MCP client | [Assistant setup](docs/MCP.md) |
| Check browser endpoints, permissions and limits | [HTTP API](docs/API.md) |
| Build from source or run tests | [Development guide](docs/CONTRIBUTING.md) |

## Feedback

[Report a bug](https://github.com/rusahu/Chordvault/issues), [suggest an idea](https://github.com/rusahu/Chordvault/discussions/categories/ideas) or [ask a question](https://github.com/rusahu/Chordvault/discussions/categories/q-a). Only repository collaborators can open pull requests.

## License

[GNU Affero General Public License v3.0 or later](LICENSE)
