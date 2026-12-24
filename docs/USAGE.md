# Musician’s guide

[ChordVault](../README.md) opens on the public song library. You can read charts, transpose them and build a setlist in your browser without an account. Sign in to save songs or use your setlists on another device. If registration is closed, ask an admin for an invite code.

## Find a song

Search by title, artist or a phrase from the lyrics. For Chinese songs, try Chinese characters or pinyin. Narrow the results by language or tag. Open a song to see the chart and any alternate versions.

![Song library with search, language and tag filters above the results](screenshots/browse.png)

## Add a chart

Choose **New Song** and paste the chart into the editor. Check the detected format and compare the preview with the original. Fill in the title and language, then check the key. The key determines how transposition and number notation work.

### Supported formats

ChordVault stores charts as [ChordPro](https://www.chordpro.org/). Put a chord in square brackets immediately before the syllable where it changes.

```text
{title: Example}
{x_language: en}
{key: C}
{tempo: 96}

[C]Sample text
```

For **chords over lyrics**, paste both lines together. Preserve spaces so the chord lands over the correct letter.

```text
C
Sample text
```

For **Ultimate Guitar text**, keep the section headings along with the chord and lyric lines.

```text
[Verse]
C
Sample text
```

You can also add an artist, tags, tempo in BPM and a YouTube link. Before saving, check **Public**. It starts on for a new song. Turn it off for a private draft. The song owner and admins can access private charts.

### Fix a chord or save an arrangement

- In **Move chords**, select a chord, then tap the letter where it belongs. Tap a letter without selecting a chord to add one. Check **Preview** before saving.
- **Save** updates the chart you’re editing. To keep the original, use **Save as new version**. On someone else’s chart, use **Save as my version** for your own arrangement. A new version inherits the original’s visibility, so a version of a public chart is public.
- For a mistake in someone else’s chart, submit a correction. The song owner or an admin reviews it before it changes the published chart.

### Import and export files

Admins can use **Settings → Import & Export → Import Songs** to load up to 500 files per batch (20 on the demo). Select `.cho`, `.chopro`, `.pro`, `.chordpro`, `.crd` or `.txt` files. A missing title falls back to the filename. **Bulk imports are public.** Use the editor for private material.

Signed-in users can choose **Export Songs** for a ZIP of accessible charts. A song export leaves out accounts, settings and setlists. For a server backup, follow the [hosting guide](SELF_HOSTING.md#back-up-and-upgrade).

## Prepare a setlist

- **As a guest**, open **Setlists → My Setlists → New Setlist**. Enter a name. Local setlists stay in this browser and have no date or sharing controls. Clearing site data can erase them.
- **When signed in**, choose **Setlists → New Setlist** to save across devices. The new setlist is **public by default** as soon as you submit its name. For a private set, start with a neutral name, turn off **Public setlist** in the editor and wait for the change to save before renaming it or adding details. You can set an event date here too.

1. Choose **+ Add Songs**. Add a song twice if you want to bring it back at the end. Drag the handles to put the songs in order.
2. Set the key on each entry. The opening song can come back in a higher key without changing the first entry or the library chart.
3. Start **Play setlist** or select an entry to start there. When editing your saved setlist during playback, choose **Save to Setlist** for a change just to that entry. Use **Save as New Version** to keep a separate library arrangement.

Share a public setlist by copying its link. People who cannot open a private song see a placeholder in its place. Check the link while signed out before sharing it with the team.

## Read and play

Tap **Key** to transpose. Choose **123** for Nashville numbers, or look under **More → Number notation** on a tablet. Use **A−** and **A+** to adjust text size. **Fit** tries different sizes and column layouts. Long charts may still need scrolling.

<p align="center">
  <img src="screenshots/mobile-song-view.png" width="320" alt="Phone view of a chord sheet with the song controls visible">
</p>

During playback, swipe left or right or use the navigation buttons. The playback settings apply across songs. Adjust the current song’s controls for an exception. The browser remembers your preferred font size. Per-song font and column changes last for this playback session. Save a key change to keep it for next time.

For a paper copy, open the song or start setlist playback, use the PDF download action and open the downloaded file to print. Check the keys and page breaks before handing it out.

### Keyboard shortcuts

| Key | Song | Setlist playback |
| --- | --- | --- |
| ↑ / ↓ | Transpose up / down | Transpose up / down |
| + / − | Transpose up / down | — |
| 0 | Reset key | — |
| N | Toggle numbers | Toggle numbers |
| ← / → | — | Previous / next song |
| E | — | Edit the current entry when available |
| Esc | — | Leave the editor or exit playback |

Move focus out of text fields before using shortcuts.

## Offline playback

Before leaving Wi-Fi, download the library on **each device and browser** you plan to use. Use the installed app or the production site over HTTPS or localhost.

1. Sign in, open **Settings → Offline library** and enable **Keep my library offline**.
2. Wait for the app and fonts to finish preparing. Check the song and setlist counts and **Last downloaded**. The download includes public songs, your private songs and your saved setlists.
3. After the last rehearsal edit, leave playback, finish any edits and choose **Refresh now**. Open the setlist in airplane mode to check it before the event.

The app checks for changes when you return to it or reconnect. It can skip a repeat check within five minutes and defers refreshes during playback and unsaved edits. If nothing changed, **Last downloaded** stays the same. A failed refresh can leave the previous download available.

Offline access is view-only. You can search, play, transpose and export PDFs. Reconnect to save edits or fetch missing songs. When an app update is ready, finish playing and close all ChordVault tabs before reopening.

**Use a trusted device.** The download is stored unencrypted in the browser. Signing out or turning off the download removes it. A disconnected device cannot receive permission changes until it reconnects. The browser can also clear stored data when space is low.
