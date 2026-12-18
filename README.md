# Markdown Converter

Convert common office and web documents into readable Markdown without sending files anywhere. Markdown Converter is a Manifest V3 Chrome extension that processes documents on your device and downloads each `.md` result through Chrome.

> **Screenshots:** No product screenshots are published yet. The interface preview is not represented by mock images.

## Features

- Convert multiple files in one batch, with per-file status and overall progress.
- Add files with the picker or drag and drop; repeated selections are skipped.
- Download results automatically to Chrome's default Downloads folder.
- Preserve source filenames by appending `.md`; Chrome safely uniquifies existing names.
- Convert entirely in the browser. No Python, local server, account, or remote document upload.
- Responsive interface with automatic light/dark theme support.
- Keep processing after an individual file fails and show a final success/failure summary.

## Supported formats

| Input | Conversion |
| --- | --- |
| PDF | Extractable text in page order, with page headings. Scanned pages are clearly marked; OCR is not included. |
| DOCX | Headings, paragraphs, lists, hyperlinks, and tables via Mammoth HTML conversion and Markdown formatting. |
| PPTX | Slides in presentation order, title and text shapes, and tables. |
| XLSX, XLS | One section per worksheet with a Markdown table. |
| HTML | Headings, paragraphs, links, lists, and tables. |
| CSV | Quoted fields and rows rendered as an escaped Markdown table. |

## Technologies

- Chrome Extensions Manifest V3, JavaScript, HTML, and CSS
- [PDF.js](https://github.com/mozilla/pdf.js), [Mammoth](https://github.com/mwilliamson/mammoth.js), [SheetJS](https://github.com/SheetJS/sheetjs), [JSZip](https://github.com/Stuk/jszip)
- [Turndown](https://github.com/mixmark-io/turndown) with its GFM plugin, [Papa Parse](https://github.com/mholt/PapaParse)
- Vite for local dependency bundling and Vitest with jsdom for converter tests

All executable dependencies are bundled into the extension at build time; it does not fetch scripts from a CDN.

## Requirements

- Google Chrome 109 or later
- Node.js 20 or later and npm, only if building from source

## Install from a release ZIP

1. Download and extract `markdown-converter-extension.zip`.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the extracted extension directory (the directory containing `manifest.json`).
5. Pin Markdown Converter if desired, then select its toolbar icon to open the full-page converter.

The ZIP is also generated locally by `npm run package` and saved to `release/markdown-converter-extension.zip`.

## Build from source

```sh
npm ci
npm test
npm run package
```

`npm run build` creates the unpacked extension in the ignored `dist/` directory. Load that directory with **Load unpacked**. `npm run package` builds it and creates the distributable ZIP under `release/`.

## Usage

1. Open Markdown Converter from its Chrome toolbar icon.
2. Choose **browse your files** or drop documents in the upload area.
3. Check the file list and select **Convert to Markdown**.
4. Follow per-file statuses and the progress bar. Chrome downloads each successfully converted Markdown file to its default Downloads folder; no output folder is requested.

The generated names retain the full original extension, for example `document.pdf.md`. If that name already exists, Chrome's `uniquify` conflict handling chooses a distinct name instead of overwriting it. Saved status is shown only after Chrome reports the download as complete.

## Project structure

```text
public/                 Manifest, toolbar background handler, and PNG icons
src/css/                Responsive interface and theme styles
src/js/app.js           File list, batch state, progress, and downloads
src/js/converters/      PDF, DOCX, PPTX, Excel, HTML, and CSV converters
src/js/utils/           Markdown table and XML helpers
tests/                  Focused format conversion tests
scripts/                Distributable ZIP packaging
index.html              Extension page
release/                Generated distributable ZIP
```

## Conversion limitations

- PDF text extraction follows the document's text layer. Image-only/scanned pages are identified, but OCR, layout reconstruction, and image extraction are not provided. Complex multi-column layouts may not read in visual order.
- DOCX is converted through Mammoth's semantic HTML representation. Highly specialized Word layout, embedded media, tracked changes, and some rich formatting may not map exactly to Markdown; conversion warnings are included in output when Mammoth reports them.
- PPTX extracts slide text in shape order and tabular cell text. Charts, notes, images, animations, and complex visual layout are not converted. Speaker notes are excluded.
- Excel output uses displayed cell values; formulas are not preserved as formulas, and charts, formatting, and merged-cell layout are not reproduced.
- HTML and CSV are converted as text and tables; CSS styling and non-tabular layout are not retained.
- Password-protected, corrupt, unsupported, or empty files fail individually. The remaining files in the batch continue.
- Large or unusually complex files can take longer and require memory proportional to their size. Conversions run sequentially to limit resource usage.
- Chrome may display its own download warnings or policy controls. The extension requests no output-directory choice and uses Chrome's default download location.

## Verification status

The converter unit tests cover generated samples for PDF, DOCX, PPTX, XLSX, HTML, and CSV. The production build and ZIP packaging have been checked. The Chrome UI and actual `chrome.downloads` integration were not verified in the development environment; install the unpacked `dist/` build in Chrome Developer mode and test the download workflow before release.

## Privacy and security

Documents are read and converted locally by bundled JavaScript libraries. The extension has only the `downloads` permission, used to save Markdown results. It has no network permission, does not upload documents, does not use a server, and stores no document content. Files are downloaded with `saveAs: false`; duplicate output names are handled by Chrome's non-overwriting `uniquify` behavior.

## Future improvements

- OCR for scanned PDFs
- Better fidelity for complex slide layouts and embedded media
- Optional conversion previews and richer layout diagnostics
- Browser-level integration tests covering Chrome's download manager

## Contributing

Issues and pull requests are welcome. For changes to converters, include a small local fixture or generated sample and a focused regression test. Run `npm ci`, `npm test`, and `npm run build` before submitting. Do not commit private documents, generated test data containing personal information, secrets, or `node_modules/`.

## License

This project is distributed under the MIT License; see [LICENSE](LICENSE). Third-party libraries retain their own license terms and notices.
