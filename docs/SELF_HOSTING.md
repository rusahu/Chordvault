# Self-hosting ChordVault

Start with the [Docker quick start](../README.md#quick-start) for an empty library. For an existing installation, [make a backup first](#back-up-and-upgrade). The examples below use the quick start’s `compose.yaml` and run from the directory containing it.

## Claim the first account

Keep the service on loopback until you register the owner. On a remote Docker host, forward the port to your computer with `ssh -N -L 3100:127.0.0.1:3100 user@your-server`. Visit `http://localhost:3100` while the tunnel is open.

Once the first account exists, registration closes by default. Use the admin panel to generate a single-use invite for each team member or open registration if anyone should be able to join. Closing registration still allows guests to read public songs and setlists.

## Connect other devices

Choose one address for the team, such as `https://music.example.org`. Point its DNS record at your reverse proxy and configure HTTPS. Set the exact browser origin in `.env`, including a nonstandard port if present. Leave off the path and trailing slash.

```dotenv
BETTER_AUTH_URL=https://music.example.org
```

With Caddy running on the Docker host, a site block can forward the whole site to the loopback port.

```caddyfile
music.example.org {
    reverse_proxy 127.0.0.1:3100
}
```

Keep the original `Host` header and pass all paths through, including `/api/auth/`, `/mcp` and `/.well-known/`. A proxy in another container needs a shared Docker network and the service address `chordvault:3100`. Express trusts one proxy hop, so restrict direct access to the backend and have the proxy set the forwarded client address.

Apply environment changes with `docker compose up -d`. A plain restart keeps the old container environment. Visit the new address, sign in again and open a saved song. Each origin has its own cookies and browser storage. Make a fresh offline download there.

## Configuration

Keep credentials in `.env`, restrict who can read it and exclude it from source control. See [the example environment](../.env.example) for the common settings.

| Variable | Purpose |
| --- | --- |
| `BETTER_AUTH_SECRET` | Required random secret of at least 32 characters. Generate once and retain with the database. |
| `BETTER_AUTH_URL` | Defaults to `http://localhost:3100` with the default port. Only `localhost` and `127.0.0.1` can use plain HTTP. |
| `AUTH_PASSWORD_ENABLED` | Defaults to `true`. Leave enabled during account migration. |
| `AUTH_GOOGLE_ENABLED` | Defaults to `false`. Enabling it requires both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. |
| `MCP_ENABLED` | Defaults to `false`. Enables the [assistant endpoint and OAuth provider](MCP.md). |
| `MCP_ALLOWED_ORIGIN` | Optional. Must match the origin of `BETTER_AUTH_URL` when MCP is enabled. |
| `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | Set together to check registration and invite redemption with Cloudflare Turnstile. |
| `PORT` and `BIND_HOST` | Node listens on port `3100` by default. For Docker, restrict access using the host port mapping. |
| `DB_PATH` | Defaults to `./data/chordvault.db`. Keep the SQLite database inside persistent storage. |
| `DEMO_MODE` | Reserved for disposable sample libraries. Enables a shared demo account and disables MCP and account management. |

The image runs the server as the owner of `/app/data`. Create the host’s `data` directory as the intended user before starting. If SQLite cannot open the database, check ownership and write access to the directory as well as the file.

## Google sign-in

Password and Google sign-in can coexist on one account. Google is optional for both ChordVault and [MCP](MCP.md).

1. Create a Google OAuth **Web application** client. Under **Authorized redirect URIs**, add `https://music.example.org/api/auth/callback/google` with your actual origin.
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `AUTH_GOOGLE_ENABLED=true` in `.env`. Keep `AUTH_PASSWORD_ENABLED=true` and run `docker compose up -d`.
3. Existing password users should sign in and link Google in **Settings** with the same verified email. A user enrolling from an older library can choose **Link Google** during enrollment. Registering again creates a separate account.
4. Have each user sign out and sign back in with Google. Check their existing songs and setlists. **Settings → Public profile** lets them change the name shown to others without renaming their account.

**For Google-only access**, first verify a standalone Google sign-in for every active account, including the owner. Then set `AUTH_PASSWORD_ENABLED=false` and recreate the service. Startup fails if an active account still needs verification. Restore password sign-in and recreate the service to finish linking. This recovery path works only for accounts that have a password.

If sign-in fails, compare the browser address, `BETTER_AUTH_URL` and the origin of the registered callback. The callback must end in `/api/auth/callback/google`. Check `docker compose logs --tail=50 chordvault` for startup errors before changing credentials.

## Back up and upgrade

Check the [release notes](https://github.com/rusahu/Chordvault/releases) for the versions you’re crossing. Record the running image tag or digest and keep the image available. The `latest` tag moves between releases.

1. Finish pending edits and close the app on all devices. Stop the service so the database and any SQLite journal files are consistent. Back up the **whole data directory**, environment and Compose file together.

   ```sh
   umask 077
   docker compose stop
   tar -czf "../chordvault-$(date +%Y%m%d-%H%M%S).tar.gz" compose.yaml .env data
   ```

2. Check that the archive is readable with `tar -tzf ../chordvault-YYYYMMDD-HHMMSS.tar.gz` (substitute the saved filename), keep a protected copy off the host and test restoration in an isolated directory. If backup fails, start the existing service with `docker compose start` and resolve the error before upgrading.
3. Preserve `BETTER_AUTH_SECRET` across upgrades. Changing it can invalidate sessions and make encrypted provider credentials unreadable. For an older installation without this secret, follow the [account migration steps](#migrate-from-v1) first.
4. Choose the target image in `compose.yaml`. To pin a release, replace `latest` with the published image tag, for example `2.2.1` for [v2.2.1](https://github.com/rusahu/Chordvault/releases/tag/v2.2.1).

   ```sh
   docker compose pull
   docker compose up -d
   docker compose ps
   ```

5. Sign in as the owner and check an existing chart, setlist and private song. Verify sign-in for a regular user before reopening access. Refresh offline copies after the update.

### Migrate from v1

Read the [v2 account changes](https://github.com/rusahu/Chordvault/releases/tag/v2.0.0). Rehearse the upgrade on a copy. Generate a **new** `BETTER_AUTH_SECRET` with `openssl rand -hex 32`, distinct from the old `JWT_SECRET`. Add it to the existing environment without overwriting the file. Set the correct browser origin, keep passwords enabled and leave MCP off during migration.

After starting the new image, each person signs in with their exact previous username and password. Complete enrollment with an email or [link Google](#google-sign-in). The account ID, role, songs, setlists and settings stay together. Old JWTs no longer work. Use [MCP](MCP.md) for assistant access.

### Restore or roll back

Stop the service and keep the current data separately. Extract the backup into an empty directory, restore the **matching old image** in the saved Compose file and verify the data directory’s ownership. Start the restored stack with `docker compose up -d`. Keep it isolated until the owner has verified the library. Never run an older image against a migrated database. Changes made since the backup need separate reconciliation.

For a source build, see [local development and Docker builds](CONTRIBUTING.md#local-development).
