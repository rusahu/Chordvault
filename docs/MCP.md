# Connect an assistant

Use the [ChordVault](../README.md) Model Context Protocol (MCP) server to search your library, edit a chart or prepare a setlist. In **Settings → Integrations**, copy the **MCP endpoint** and choose how the app will connect. Both methods use the same Streamable HTTP URL, such as `https://music.example.org/mcp`.

| Method | Choose it when | End access |
| --- | --- | --- |
| [OAuth](#oauth) | The app can open a browser for approval and register automatically. | Disconnect the app under **OAuth**. |
| [Personal access token](#personal-access-token) | The client accepts a bearer token or needs to run unattended. | Revoke that token under **Personal access tokens**. |

Google sign-in is optional. It signs you in to ChordVault. You separately decide which apps can access your library.

## Enable the server

The host sets `MCP_ENABLED=true` and `BETTER_AUTH_URL` to the exact site origin in `.env`, then runs `docker compose up -d`. Use [HTTPS and forward all paths](SELF_HOSTING.md#connect-other-devices). A hosted assistant needs to reach the server from its own network. Local clients can use loopback HTTP for development. The public demo disables MCP.

## Choose permissions

Start with read access. Choose permissions separately for songs and setlists. Each level includes the earlier levels for that resource.

| Level | Songs | Setlists |
| --- | --- | --- |
| Read | Find songs, charts, versions and tags. | Find setlists and read their structure. |
| Write | Create or edit private songs and arrangements. | Create and edit private setlists, including order and keys. |
| Publish | Publish or change a public song you own. | Publish or change a public setlist you own. |

Add **Songs → Read** to see song details in a setlist, add, change or remove an entry, copy a setlist or publish one. For example, **Songs → Read** and **Setlists → Write** let an assistant build a private rehearsal set without editing any library charts.

New songs, arrangements and setlists default to private through MCP. Changing a public item requires Publish even if the change makes it private. An assistant can edit only your own records. Only connect apps you trust with the private material they can read.

## OAuth

1. Add the endpoint to the client and start authorization there. Choose automatic registration (DCR) if prompted. Registering a client grants no library access.
2. Sign in to ChordVault. Check the account, app name and callback destination. App names are supplied by the client. Decline requests you did not start.
3. Check the permissions. Leave **Stay connected until I disconnect** unchecked for one hour of access without renewal. Select it to let the app renew access even after long periods of inactivity.
4. Approve and return to the client. It may ask to store credentials in the operating system’s keychain.

To stop access, go to **Settings → Integrations → OAuth** and disconnect the app. This revokes that app’s access and refresh tokens for your account. Existing approvals with an expiry keep their original deadline until you authorize again.

## Personal access token

1. Open **Settings → Integrations → Personal access tokens**. Give each client its own named token and choose the permissions it needs.
2. Choose a lifetime in days, calendar months or years, or **Never** to keep it valid until revoked. The default is 90 days.
3. Choose **Create token** and copy the secret while it is visible. Store it in a secret manager and have it set `CHORDVAULT_TOKEN` in the client environment. Keep the value out of prompts, URLs, shell history and repositories.

If a token is lost or exposed, revoke it in the same panel and create a replacement. The secret is displayed only once.

## Client examples

Replace `https://music.example.org/mcp` with the endpoint shown in Settings. **Setup guides** in the app includes examples for your own server.

### Codex

Add the server to [Codex’s MCP configuration](https://developers.openai.com/codex/mcp/) in `~/.codex/config.toml`.

```toml
[mcp_servers.chordvault]
url = "https://music.example.org/mcp"
```

For OAuth, run `codex mcp login chordvault`. For a personal token, add `bearer_token_env_var = "CHORDVAULT_TOKEN"` under the same heading and start Codex with that environment variable set. Use one method per connection.

### Claude Code

For OAuth, register the HTTP server with [Claude Code](https://code.claude.com/docs/en/mcp), then open `/mcp` inside Claude Code and authenticate.

```sh
claude mcp add --transport http chordvault https://music.example.org/mcp
```

For a token, use this configuration in a trusted project’s `.mcp.json` instead. Claude Code expands the environment variable at launch.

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

### Claude.ai

In [Connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), add a custom connector with the public HTTPS endpoint. Choose OAuth and automatic registration (DCR), then connect and approve access in ChordVault.

### Other MCP clients

Use Streamable HTTP with a single `Authorization: Bearer <token>` header or OAuth discovery, dynamic client registration and authorization code with S256 PKCE. The resource is the full MCP endpoint. Use an HTTPS or native loopback HTTP callback. See the [discovery paths and limits](API.md#mcp-and-oauth).

## Try it

- “Find songs tagged for the opening and show their keys. Leave the library unchanged.”
- “Duplicate Sunday’s setlist as a private rehearsal set. Change only the last occurrence of the opening song to D.”
- “Review the chart in this document and show the converted ChordPro before saving a private version.”

For a document or image, the assistant must be able to read the source itself. ChordVault receives the resulting chart text. Review chord placement in the [editor](USAGE.md#add-a-chart) before sharing it.

## Tool reference

| Task | Tools |
| --- | --- |
| Find charts | `search_songs`, `get_song`, `get_song_versions`, `list_tags` |
| Save charts | `create_song`, `update_song`, `create_song_version` |
| Find sets | `search_setlists`, `get_setlist` |
| Prepare sets | `create_setlist`, `update_setlist`, `duplicate_setlist` |
| Arrange entries | `add_setlist_song`, `update_setlist_entry`, `reorder_setlist`, `remove_setlist_song` |

A setlist entry ID identifies one occurrence of a song. Removing it leaves the library chart intact. No tool deletes a library song or an entire setlist.

For custom clients, request cumulative scopes such as `songs:read`, `setlists:read` and `setlists:write`. Read an item before editing or copying it and send its revision as `expected_revision`. Give each write a new UUID as `idempotency_key`. Retry an uncertain result on the same connection with the identical arguments and key within 24 hours. On a revision conflict, read the latest state and review the change before sending a new write with a fresh key.
