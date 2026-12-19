# Markdown Converter

Markdown Converter is a privacy-focused Manifest V3 Chrome extension that converts common office and web documents into Markdown locally. Version 2.0 adds a compact toolbar popup, persistent job and history records, and a background processing document while preserving the original converter modules.

> **Screenshots:** No Chrome screenshots are included. A real browser capture was not available during this release work; mock screenshots are intentionally not used.

## Features

- Convert multiple documents and track per-file status and overall progress.
- Paste file objects with **Ctrl + V** where the browser exposes them; use drag-and-drop or **Add files** otherwise.
- Convert all ready files or only selected files; retry failed conversions when the source is retained.
- Cancel queued work, remove individual entries, and clear completed work.
- Use an offscreen processing document and persist queued-job metadata independently of the popup. Popup-close and restart recovery are implemented but still require manual verification in Chrome.
- Search and filter persistent local history by filename, status, and format.
- Choose dark, light, or system theme; configure notifications, automatic downloads, history retention, clipboard importing, and automatic copying of converted Markdown.
- Download Markdown directly to Chrome's default Downloads folder without a save dialog. Existing names are not overwritten.
- Process files locally with bundled libraries. No account, server, or document upload.

## Clipboard importing

1. Copy one or more files in the file manager.
2. Open the extension popup, focus the paste area if needed, and press **Ctrl + V**.
3. If the event includes actual file objects, supported files are added to the queue.

Clipboard access is based on the browser's paste event (`clipboardData.files` and file items); filenames or text paths are never treated as document contents. Browsers and operating systems do not consistently expose file-manager clipboard data as file objects. In particular, Windows File Explorer behavior was not verified on a real Chrome installation for this release. If the popup reports that file objects are unavailable, drag the files into the popup or use **Add files**.

## Supported formats

| Input | Conversion |
| --- | --- |
| PDF | Extractable text in page order, with page headings. Scanned pages are identified; OCR is not included. |
| DOCX | Headings, paragraphs, lists, hyperlinks, and tables via Mammoth and Markdown formatting. |
| PPTX | Slides in presentation order, title and text shapes, and tables. |
| XLSX, XLS | One section per worksheet with a Markdown table; empty sheets are identified. |
| HTML | Headings, paragraphs, links, lists, and tables. |
| CSV | Quoted fields and rows rendered as an escaped Markdown table. |

## Storage and privacy

Document conversion runs locally in an extension offscreen document; the background service worker handles Chrome storage and download APIs. The popup is not the owner of the queue, so closing it does not stop active work. Chrome must remain open; work cannot continue while Chrome or the computer is shut down. Persisted queued jobs resume when the extension starts again.

Job metadata, settings, history, and download identifiers are stored in `chrome.storage.local`. Source files are held in extension IndexedDB while queued and retained after a failure for retry, subject to a combined 100 MiB cap. Successfully converted originals are removed. If automatic downloads are disabled, the generated Markdown is retained locally until downloaded or cleared. Automatic clipboard copying is enabled by default and can be turned off in Settings; each completed conversion replaces the clipboard contents, so a batch leaves its last converted file there. History keeps filenames, format, size, date, status, output filename, download metadata, and failure details; it does not store document contents. History expires according to the selected 30-, 90- (default), or 365-day retention and is capped at 500 entries. Clear history is available in both History and Settings.

The extension requests only `downloads`, `storage`, `offscreen`, `notifications`, and `clipboardWrite`. It has no network permission. Notifications and automatic clipboard copying can be disabled in Settings.

## Downloads

The generated filename appends `.md` to the complete source filename (for example, `report.docx.md`). `chrome.downloads.download()` uses `saveAs: false` and `conflictAction: "uniquify"` so Chrome writes to its default Downloads location without overwriting an existing file. The extension records **Saved** only after Chrome reports completion. Interrupted downloads are recorded as failures.

## Installation

### From a release ZIP

1. Download and extract `markdown-converter-extension.zip`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Select **Load unpacked** and choose the extracted directory containing `manifest.json`.
4. Pin Markdown Converter and open it from the toolbar.

### Build from source

Requirements: Google Chrome 116 or later to run the extension; Node.js 20 or later and npm to build it.

```sh
npm ci
npm test
npm run build
npm run package
```

`npm run build` creates the unpacked extension in `dist/`. Load that directory with **Load unpacked**. `npm run package` creates `release/markdown-converter-extension.zip`; the archive contains the production build and third-party license notices, with `manifest.json` at its root.

## Usage

1. Open the toolbar popup and paste, drag in, or add supported files.
2. Select individual ready files if needed, then choose **Convert selected** or **Convert all**.
3. The offscreen processor is intended to keep work independent of the popup while Chrome is running; verify this lifecycle in Chrome before relying on it.
4. Review completed, failed, and pending downloads in the popup or History tab.
5. In Settings, change the theme, notification preference, download behavior, history retention, clipboard import preference, or automatic Markdown clipboard copying.

When automatic downloads are disabled, conversion results remain in extension storage until you choose **Download** in History. Failed source files remain available for retry until removed; pending data and failed files can be removed from the Convert tab.

## Project structure

```text
public/                  Manifest and extension icons
src/css/                 Popup theme and layout
src/js/app.js            Popup tabs, file management, history, and settings
src/js/background.js     MV3 service worker and offscreen lifecycle
src/js/offscreen.js      Persistent conversion queue and download tracking
src/js/converters/       PDF, DOCX, PPTX, Excel, HTML, and CSV converters
src/js/utils/            Markdown, file-import, and local-storage helpers
tests/                   Converter regression and file-import helper tests
scripts/                 Production ZIP packaging
index.html               Toolbar popup and options page
offscreen.html           Background conversion document
CHANGELOG.md             Version history
```

## Conversion limitations

- PDF extraction uses the document text layer; there is no OCR, image extraction, or full page-layout reconstruction. Multi-column reading order may vary.
- DOCX is converted from Mammoth's semantic HTML. Specialized layouts, embedded media, tracked changes, and some rich formatting may not map exactly.
- PPTX extracts slide text and tables. Charts, notes, images, animations, and complex layout are not converted.
- Excel output uses displayed cell values; formulas, formatting, charts, and merged-cell layout are not preserved.
- HTML styling and non-tabular layout are not retained.
- Password-protected, corrupt, unsupported, or empty files fail individually; other queued files continue.
- Large or complex files require memory proportional to their size. Files are converted sequentially.
- Closing Chrome stops active processing. The implementation persists queued work and attempts recovery at the next extension start, but popup-close, service-worker-restart, and browser-restart recovery have not been verified in a live Chrome session. The currently converting file may need to run again.
- Actual Windows Explorer clipboard support, browser popup behavior, notification delivery, and Chrome download integration require manual verification in Chrome and were not exercised by the automated test suite.

## Testing and verification

The Vitest suite exercises PDF, DOCX, PPTX, XLSX, XLS, HTML, and CSV conversion using generated samples, plus pure file-import helper behavior (file-object extraction, empty/text-only clipboard data, extension recognition, and duplicate identity). CI runs `npm ci`, `npm test`, `npm run build`, and `npm run package`, then checks that the ZIP was created.

The tests do not simulate Windows Explorer's native clipboard or Chrome's real extension lifecycle/download manager. Install the unpacked build in Chrome to verify toolbar behavior, clipboard file objects, popup closure/reopen, restart recovery, and completed downloads before publishing a release.

## Contributing

Issues and pull requests are welcome. Converter changes should include a focused regression test using a small generated or synthetic input. Run `npm ci`, `npm test`, `npm run build`, and `npm run package` before submitting. Do not commit private documents, personal test data, secrets, or `node_modules/`.

## License

This project is distributed under the MIT License; see [LICENSE](LICENSE). Third-party libraries retain their own license terms; production packaging includes third-party notices.
