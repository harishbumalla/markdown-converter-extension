# Changelog

## [2.0.0] - 2026-12-19

### Added

- Compact dark-first toolbar popup with Convert, History, and Settings tabs.
- File import via paste events when Chrome provides actual file objects, plus drag-and-drop and multi-file picker fallbacks.
- Persistent job metadata, local history, search, status/format filters, retention, and individual or bulk history removal.
- IndexedDB-backed queue sources, bounded to 100 MiB, retained for failed-job retry and deleted after successful conversion.
- Offscreen conversion processing and persisted queue recovery implementation; popup closure and restart recovery require manual Chrome verification.
- Convert all/selected, retry failed, remove individual entries, cancel queued work, and clear completed controls.
- Dark, light, and system themes; notification, automatic-download, history-retention, and clipboard settings.
- Chrome download completion tracking and optional deferred Markdown downloads.
- File-import helper tests and a GitHub Actions workflow for tests, production build, and ZIP packaging.

### Changed

- The toolbar action now opens a 376 × 600 popup. The same compact interface remains available as the options page.
- Chrome 116 is the minimum supported version for the extension context detection and lifecycle APIs.
- Extension, npm package, and lockfile versions are synchronized at 2.0.0.
- Existing converter modules and their V1 conversion behavior are preserved.

### Known limitations

- Native Windows File Explorer clipboard file-object delivery is browser/OS-dependent and was not manually verified; text paths are not imported as files.
- The extension cannot process while Chrome is closed. Queued and converting state is persisted; a conversion interrupted by browser shutdown may need to run again.
- Automated tests do not exercise a live Chrome popup, notifications, or the Chrome download manager.

## [1.0.0] - Existing V1 release

### Existing features

- Manifest V3 extension with a Vite build and production ZIP packaging.
- Local conversion of PDF, DOCX, PPTX, XLSX, XLS, HTML, and CSV using bundled libraries.
- Multiple-file selection, drag-and-drop, sequential batch conversion, per-file status, and progress.
- Direct Markdown downloads to Chrome's default Downloads folder with duplicate-name protection.
- Vitest converter tests, README documentation, and MIT license.
