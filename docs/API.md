# ChordVault HTTP API

This reference covers the browser app. Paths in the tables are relative to `/api`. Use JSON objects for request bodies. For an assistant or automation, use the [MCP tools](MCP.md#tool-reference).

## Session and access

Public reads work without cookies. For example, try `curl 'http://localhost:3100/api/songs/public?page=1&limit=10'` against the [local installation](../README.md#quick-start).

The browser keeps an HttpOnly session cookie. Send the exact configured `Origin` on browser writes. For signed-in writes and `GET /api/offline-library`, also send `X-ChordVault-Session` with the `sessionId` from `GET /api/auth/session`. A session ID alone cannot authenticate a request. The browser API rejects bearer credentials.

In the tables, **member** means a signed-in account. **Admin** includes the instance owner. **Song owner** means the account that owns that particular chart. A public route still checks visibility.

## Accounts

| Method and path | Access and behavior |
| --- | --- |
| `GET /auth/config` | Public. Registration, invite availability, Turnstile site key, demo and sign-in flags. |
| `POST /auth/register` | First owner or open registration. Send `username`, `email` and `password`. |
| `POST /auth/redeem-invite` | Same fields plus a valid single-use `code`. |
| `POST /auth/login` | Send `username` and `password`. A legacy account can return `enrollment: true` instead of a session. |
| `POST /auth/enroll` | Finish password enrollment with the temporary proof cookie, `email` and `password`. |
| `POST /auth/google` | Start Google sign-in, enrollment or registration. Registration uses `intent: "register"` and a username. |
| `GET /auth/callback/google` | Google’s registered browser callback. |
| `POST /auth/link-google` | Member. Start Google linking for the current account. |
| `GET /auth/session` | Member. Current account, role, display name, session ID and sign-in status. |
| `POST /auth/logout` | Member. End this browser session. |
| `PUT /auth/password` | Member with password access. Send `current_password` and `new_password`. |

When Turnstile is configured, include `turnstile_token` on registration and invite redemption. See [account setup and migration](SELF_HOSTING.md#google-sign-in).

## Songs

Song lists accept `q`, `language` and comma-separated `tags`. For song and setlist lists, omit both `page` and `limit` for unpaginated results. Supplying either enables pagination, with page 1 and limit 20 as defaults. Both must be positive safe integers.

| Method and path | Access and behavior |
| --- | --- |
| `GET /songs/public` | Public. Browse visible song families. |
| `GET /users/:username/songs` | Public. That user’s public charts, with pagination. |
| `GET /tags` | Public. Configured tags. |
| `GET /songs` | Member. Your songs. |
| `GET /songs/:id` | Public for active public charts. Private charts require the song owner or an admin. Pending corrections have separate review checks. |
| `POST /songs` | Member. Create a chart from `content` and optional `visibility` and `format_detected`. Returns `id`. |
| `PUT /songs/:id` | Song owner or admin. Omitted content and visibility retain their values. |
| `DELETE /songs/:id` | Song owner or admin. Delete a chart. |
| `GET /songs/export` | Member. ZIP of exportable charts. |
| `POST /songs/import` | Admin. Send a `songs` array of objects with `content` and optional `visibility`. Inspect `imported`, `skipped` and indexed `errors` even on success. |
| `GET /songs/:id/versions` | Visible active versions in a song family. |
| `POST /songs/:id/version` | Member. Supply `content` for a version of a visible chart. Inherits the source visibility. |
| `POST /songs/:id/correction` | Member. Submit proposed `content` for a visible active chart. |
| `GET /songs/:id/corrections` | Song owner or admin. List pending corrections. |
| `PUT /corrections/:id/approve` | Song owner or admin. Apply a correction. Older ambiguous corrections can require an explicit `target_id`. |
| `DELETE /corrections/:id` | Song owner or admin. Reject a pending correction. |

Metadata comes from [ChordPro directives](USAGE.md#supported-formats). New browser API songs and imports default to public. For a private chart, send an explicit visibility.

```json
{
  "visibility": "private",
  "content": "{title: Example}\n{x_language: en}\n{key: C}\n[C]Sample text"
}
```

## Setlists

List filters are `q`, `date_from` and `date_to`. Dates use `YYYY-MM-DD`. Each occurrence has an `entry_id` distinct from its `song_id`. Inaccessible songs appear as placeholders with the chart and overrides removed.

| Method and path | Access and behavior |
| --- | --- |
| `GET /setlists/public` | Public. Browse shared setlists. |
| `GET /setlists/public/:id` | Public. Read a shared setlist with entries. |
| `GET /setlists` | Member. List your setlists. |
| `POST /setlists` | Member. Send `name` and optional `event_date` and `visibility`. |
| `GET /setlists/:id` | Setlist owner. Read the setlist and entries. |
| `PUT /setlists/:id` | Setlist owner. Replace metadata. Send all three fields to preserve the date and visibility. |
| `DELETE /setlists/:id` | Setlist owner. Delete the setlist. |
| `POST /setlists/:id/songs` | Setlist owner. Append a visible active `song_id` with optional `target_key` and `nashville`. Returns `entry_id` and `position`. |
| `PUT /setlists/:setlistId/entries/:entryId` | Setlist owner. Change `target_key`, `nashville` or `content_override`. |
| `DELETE /setlists/:setlistId/entries/:entryId` | Setlist owner. Remove one occurrence. |
| `PUT /setlists/:id/reorder` | Setlist owner. Send `entry_ids` with every entry exactly once in the desired order. |

**On both create and metadata replacement**, omitted visibility becomes `public` and an omitted date becomes empty. Use `null` to clear a target key or chart override. Number notation accepts a boolean or `0` / `1`.

## Settings and offline library

All routes here require a member session.

| Method and path | Behavior |
| --- | --- |
| `PUT /settings/display-name` | Send `displayName`. An empty string restores the username. |
| `GET /settings/languages`, `PUT /settings/languages` | Read or replace the `languages` array of preferred codes. |
| `GET /settings/mcp-tokens` | Endpoint, enabled flag and token metadata. |
| `POST /settings/mcp-tokens` | Send `name` and cumulative `scopes`. Choose at most one of `expires_in_days`, `expires_in_months`, `expires_in_years` or `never_expires: true`. Returns the secret once. |
| `DELETE /settings/mcp-tokens/:id` | Revoke the selected token. |
| `GET /settings/mcp-connections` | List connected OAuth apps. |
| `DELETE /settings/mcp-connections/:id` | Disconnect an app and revoke its grants. |
| `GET /offline-library` | Private snapshot. Send the session header and optionally `If-None-Match` with the previous ETag. An unchanged snapshot returns `304` without a body. |

## Administration

All routes here require an admin. Nobody can manage their own account or modify the owner through the user management endpoints. Only the owner can manage admins or promote a user. Demo mode blocks account and configuration changes.

| Method and path | Behavior |
| --- | --- |
| `GET /admin/stats` | Counts, recent activity and language distribution. |
| `GET /admin/users`, `POST /admin/users` | List users or create a password account with `username`, `email` and `password`. |
| `PUT /admin/users/:id/role` | Set `role` to `user` or `admin`. |
| `PUT /admin/users/:id/disabled` | Set boolean `disabled`. |
| `PUT /admin/users/:id/password` | Reset a user’s `password`. |
| `DELETE /admin/users/:id` | Delete a user. |
| `DELETE /admin/songs/:id` | Delete a song. |
| `GET /admin/invites`, `POST /admin/invites` | List invites or generate a code. |
| `DELETE /admin/invites/:id` | Cancel an unused invite. |
| `GET /admin/corrections` | Review pending corrections across the library. |
| `GET /admin/config`, `PUT /admin/config` | Read or set boolean `allowRegistration`. |
| `GET /admin/tags`, `PUT /admin/tags`, `DELETE /admin/tags` | Read tags with usage, replace the `tags` array or restore defaults. |

## MCP and OAuth

These are **absolute paths**. When [MCP is enabled](MCP.md#enable-the-server), clients connect to `/mcp` with Streamable HTTP. Supply a single bearer header and no query string. The host and any supplied origin must match the configured site.

- Discovery uses `GET /.well-known/oauth-protected-resource/mcp` and `GET /.well-known/oauth-authorization-server/api/auth`.
- OAuth uses `POST /api/auth/oauth2/register`, `GET /api/auth/oauth2/authorize`, `POST /api/auth/oauth2/token` and `POST /api/auth/oauth2/revoke`.
- The signed-in approval flow uses `POST /api/auth/oauth2/preview`, `POST /api/auth/oauth2/continue` and `POST /api/auth/oauth2/consent`.

## Limits and recovery

| Request group | Production limit per IP |
| --- | --- |
| Password login, Google start and enrollment combined | 15 per 15 minutes |
| Registration and invite redemption combined | 5 per hour |
| Song export | 5 per minute |
| Other browser writes | 50 per minute |
| Signed-in reads | 200 per minute |
| Guest reads | 10 per 5 seconds and 60 per minute |
| `/mcp` | 300 per minute, plus 200 reads and 50 writes per minute per account |

Browser JSON bodies are limited to 26 MiB and MCP requests to 1 MiB. Text limits use JavaScript string length (UTF-16 code units). See [server limits](../lib/constants.js), [shared limits](../shared/public-constants.json) and [validators](../lib/validation.js).

- Chart text and entry overrides allow 100,000 units each. Titles and setlist names allow 200, YouTube URLs 500 and display names 80. Tempo ranges from 1 to 300 BPM.
- A batch accepts 500 songs (20 on the demo). A reorder accepts 1,000 IDs. The configured list allows 50 tags of up to 30 units each. A member can select 10 preferred languages.
- Usernames allow 3–50 units and passwords 6–256. Use a long, unique password.

On `400`, correct the request using the returned `error`. On `401`, sign in again. For `403`, check origin, permissions and account state. A `404` can hide an inaccessible record. On `409 SESSION_CHANGED`, reload and verify the active account before retrying. On `429`, wait for the indicated retry window. After an interrupted browser write, check the saved state before resubmitting it. [MCP retries](MCP.md#tool-reference) use a separate idempotency key.
