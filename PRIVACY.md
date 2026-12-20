# Privacy Policy - AlphaAi Scribbl

Last updated: 2026-12-21

AlphaAi Scribbl is a browser extension that saves transcripts of Google Meet and Microsoft Teams calls from the captions they display.

## What data the extension handles

When you press Start during a Google Meet or Microsoft Teams call, the extension reads the captions shown on the page and stores, for each utterance:

- the speaker's name as shown by Meet or Teams,
- the caption text,
- the time offset from the start of the session.

It also stores the session title, the meeting code (Google Meet) or meeting name (Microsoft Teams), start and end times, your settings (automatic download on/off and the download folder name) and the number of new transcripts you have not opened yet.

## Where the data is stored

All data is stored locally in your browser (IndexedDB and `chrome.storage`) on your device. Transcripts you download are saved as `.txt` files to your Downloads folder.

## What the extension does not do

- It does not send any data to any server. The extension makes no network requests.
- It does not use analytics, tracking or advertising.
- It does not sell, share or transfer your data to anyone.
- It does not record audio or video.
- It does not run on or read any website other than Google Meet (`meet.google.com`) and Microsoft Teams (`teams.cloud.microsoft`, `teams.microsoft.com`).

## Deleting your data

You can delete any transcript from the extension's transcript list or its preview (hold the delete button for one second). Uninstalling the extension removes all stored data from your browser. Files you have downloaded stay in your Downloads folder until you delete them.

## Your responsibility

Transcripts contain what other participants say. Make sure the participants of your meetings know that a transcript is being saved, as required by the law that applies to you.

## Contact

Questions about this policy: open an issue at https://github.com/ThaikoZ/alphaai-scribbl/issues
