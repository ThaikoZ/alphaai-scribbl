# AlphaAi Scribbl

A Chrome extension (Manifest V3) that saves a full transcript of every Google Meet and Microsoft Teams (web) call, built from the platform's own live captions. One button to start, everything stored locally in the browser.

The goal is simple: get a complete, speaker-labelled transcript of a meeting in a plain format that is easy to hand to other tools later (LLM summaries, notes, action items, search).

## Features

- **Floating bar on Meet and Teams.** Appears after you join a call. Drag it anywhere; it remembers its position.
- **One-click start and stop.** Start turns the meeting's captions on automatically and begins recording the transcript. While it runs, the record button shows a small sound wave that moves when new captions arrive; hover it to stop.
- **Live transcript preview.** See what is being captured, with speaker avatars and timestamps.
- **Transcript catalog.** Browse past transcripts without leaving the meeting (five rows at a time, the rest scrolls). The session being recorded is marked with a red "Na żywo" badge. Click a transcript to open a preview next to the list with:
  - word count, duration and each speaker's share of the conversation,
  - the full text,
  - rename, copy to clipboard, download as `.txt`, delete.
- **Quick actions.** Hover a row in the catalog to download or delete it directly.
- **Hold to delete.** Deleting a transcript, from the list or the preview, needs a 1 second hold on the trash button; a ring or fill shows the progress and letting go earlier cancels. From the keyboard, hold Space or Enter.
- **New transcript counter.** After a recording ends, the button shows a check mark and the folder shows `+N` new transcripts until you open the list.
- **Settings.** Optionally download the `.txt` automatically when a meeting ends, into a folder of your choice inside Downloads.
- **Saved as you go.** Lines are written to IndexedDB every second. Unsent lines are flushed when the page is reloaded or closed, failed writes are retried, and a session cut off by a browser crash is closed on the next start with its length taken from the last line.
- **Private by design.** No servers, no accounts, no network requests. Data lives in IndexedDB in your browser.

## How it works

Scribbl does not record audio. It reads the captions Meet or Teams already renders:

1. On Start, the content script turns on captions: in Meet through the captions button (old single toggle or newer menu), in Teams through More > Language and speech > Show live captions.
2. Every 500 ms it reads the captions region and merges the text. Meet rewrites captions as people speak and trims long blocks, so overlapping fragments are stitched together.
3. Lines are sent to the background service worker every second and saved to IndexedDB with the speaker name and time offset.

Caption language is whatever you set in Meet (Settings > Captions) or Teams (caption settings > spoken language); both remember it.

In Teams, switching to another section (Chat, Calendar) during a call removes the call view from the page, so nothing is captured until you go back to the call. The session keeps running and captions come back on automatically.

### Export format

```
Sprint review z zespołem

[00:12] Anna Kowalska: Dobra, zaczynamy przegląd sprintu.
[00:31] Ty: Skończyłem zapis transkryptu z napisów.
```

## Installation

Install it from the Chrome Web Store, or load it unpacked for development:

1. Clone this repository.
2. Open `chrome://extensions` (works in Chrome and Chromium-based browsers such as Dia).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the project folder.
5. Join a Google Meet or Microsoft Teams (`teams.cloud.microsoft`) call. The Scribbl bar appears in the corner.

## Project structure

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest. Permissions: `storage`, `downloads`; hosts: `meet.google.com`, `teams.cloud.microsoft`, `teams.microsoft.com` |
| `background.js` | Service worker: starts and stops sessions, keeps the active session state, saves transcript lines |
| `meet.js`, `teams.js` | Platform adapters: find captions, turn them on, detect the call |
| `content.js` | Shared caption polling loop |
| `widget.js` | Injects the floating bar (an extension iframe) after you join a call, handles position and dragging |
| `panel.html`, `panel.js`, `panel.css` | The bar and its panels; the same code powers the toolbar popup (`popup.html`) |
| `db.js` | IndexedDB storage for sessions and transcript lines |
| `ui.css`, `icons.js`, `fonts/` | Design tokens, icons, Inter Tight font |
| `docs/store/` | Chrome Web Store listing texts and screenshots |

No build step, no bundler, no dependencies: plain ES modules.

## Packaging for the Chrome Web Store

Bump `version` in `manifest.json`, then from the project folder:

```bash
zip -r -X dist/scribbl-$(node -p "require('./manifest.json').version").zip manifest.json *.js *.html *.css icons fonts -x "*.DS_Store"
```

`manifest.json` must be at the root of the archive. Upload the zip under Package in the developer dashboard; listing texts and permission justifications are in `docs/store/listing.md`.

## Limitations

- **Depends on Meet's and Teams' DOM.** Meet detection uses aria-labels in English and Polish, Teams uses `id` and `data-tid` attributes. When either changes its markup, those selectors are the first thing to check.
- **Only as good as the captions.** If Meet or Teams does not caption something, it is not in the transcript.
- **UI is in Polish.**

## License

The Inter Tight font in `fonts/` is licensed under the SIL Open Font License 1.1 (see `fonts/OFL.txt`).
