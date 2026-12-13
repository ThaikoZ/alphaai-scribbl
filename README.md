# AlphaAi Scribbl

A Chrome extension (Manifest V3) that saves a full transcript of every Google Meet call, built from Meet's own live captions. One button to start, everything stored locally in the browser.

The goal is simple: get a complete, speaker-labelled transcript of a meeting in a plain format that is easy to hand to other tools later (LLM summaries, notes, action items, search).

## Features

- **Floating bar on Meet.** Appears after you join a call. Drag it anywhere; it remembers its position.
- **One-click start and stop.** Start turns Meet captions on automatically and begins recording the transcript. The bar shows a live timer while it runs.
- **Live transcript preview.** See what is being captured, with speaker avatars and timestamps.
- **Transcript catalog.** Browse past transcripts without leaving the meeting. Click one to open a preview next to the list with:
  - word count, duration and each speaker's share of the conversation,
  - the full text,
  - rename, copy to clipboard, download as `.txt`, delete.
- **Quick actions.** Hover a row in the catalog to download or delete it directly.
- **Settings.** Optionally download the `.txt` automatically when a meeting ends, into a folder of your choice inside Downloads.
- **Private by design.** No servers, no accounts, no network requests. Data lives in IndexedDB in your browser.

## How it works

Scribbl does not record audio. It reads the captions Meet already renders:

1. On Start, the content script turns on Meet captions (it handles both the old single toggle and the newer captions menu).
2. Every 500 ms it reads the captions region and merges the text. Meet rewrites captions as people speak and trims long blocks, so overlapping fragments are stitched together.
3. Lines are sent to the background service worker every second and saved to IndexedDB with the speaker name and time offset.

Caption language is whatever you set in Meet (Settings > Captions); Meet remembers it.

### Export format

```
Sprint review z zespołem

[00:12] Anna Kowalska: Dobra, zaczynamy przegląd sprintu.
[00:31] Ty: Skończyłem zapis transkryptu z napisów.
```

## Installation

The extension is not published in the Chrome Web Store. Load it unpacked:

1. Clone this repository.
2. Open `chrome://extensions` (works in Chrome and Chromium-based browsers such as Dia).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the project folder.
5. Join a Google Meet call. The Scribbl bar appears in the corner.

## Project structure

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest. Permissions: `storage`, `downloads`; host: `meet.google.com` |
| `background.js` | Service worker: starts and stops sessions, keeps the active session state, saves transcript lines |
| `content.js` | Turns on Meet captions and reads them |
| `widget.js` | Injects the floating bar (an extension iframe) after you join a call, handles position and dragging |
| `panel.html`, `panel.js`, `panel.css` | The bar and its panels; the same code powers the toolbar popup (`popup.html`) |
| `db.js` | IndexedDB storage for sessions and transcript lines |
| `ui.css`, `icons.js`, `fonts/` | Design tokens, icons, Inter Tight font |

No build step, no bundler, no dependencies: plain ES modules.

## Limitations

- **Depends on Meet's DOM.** Caption and in-call detection use aria-labels in English and Polish. When Meet changes its markup, those selectors are the first thing to check.
- **Only as good as Meet captions.** If Meet does not caption something, it is not in the transcript.
- **UI is in Polish.**

## License

The Inter Tight font in `fonts/` is licensed under the SIL Open Font License 1.1 (see `fonts/OFL.txt`).
