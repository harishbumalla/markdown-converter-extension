import "../css/style.css";
import {
  DEFAULT_SETTINGS,
  HISTORY_PREFIX,
  JOB_PREFIX,
  MAX_SOURCE_BYTES,
  createHistoryEntry,
  deleteBinary,
  getBinary,
  listHistory,
  listJobs,
  pruneHistory,
  putBinary,
  readSettings,
  removeJob,
  saveHistory,
  saveJob,
  saveSettings
} from "./utils/storage.js";
import { fileIdentity, filesFromPaste, formatBytes, getExtension, isSupportedFile } from "./utils/files.js";

const elements = {
  addFilesButton: document.querySelector("#add-files-button"),
  cancelQueueButton: document.querySelector("#cancel-queue-button"),
  clearCompletedButton: document.querySelector("#clear-completed-button"),
  clearHistoryButton: document.querySelector("#clear-history-button"),
  clearListButton: document.querySelector("#clear-list-button"),
  clipboardCopySetting: document.querySelector("#clipboard-copy-setting"),
  clipboardSetting: document.querySelector("#clipboard-setting"),
  convertAllButton: document.querySelector("#convert-all-button"),
  convertSelectedButton: document.querySelector("#convert-selected-button"),
  emptyState: document.querySelector("#empty-state"),
  fileCount: document.querySelector("#file-count"),
  fileInput: document.querySelector("#file-input"),
  fileList: document.querySelector("#file-list"),
  headerSummary: document.querySelector("#header-summary"),
  historyEmpty: document.querySelector("#history-empty"),
  historyFormat: document.querySelector("#history-format"),
  historyList: document.querySelector("#history-list"),
  historySearch: document.querySelector("#history-search"),
  historyStatus: document.querySelector("#history-status"),
  notificationsSetting: document.querySelector("#notifications-setting"),
  autoDownloadSetting: document.querySelector("#auto-download-setting"),
  pasteZone: document.querySelector("#paste-zone"),
  progressFill: document.querySelector("#progress-fill"),
  progressLabel: document.querySelector("#progress-label"),
  progressTrack: document.querySelector("#progress-track"),
  progressValue: document.querySelector("#progress-value"),
  retryFailedButton: document.querySelector("#retry-failed-button"),
  retentionSetting: document.querySelector("#retention-setting"),
  settingsClearHistory: document.querySelector("#settings-clear-history"),
  settingsShortcut: document.querySelector("#settings-shortcut"),
  statusMessage: document.querySelector("#status-message"),
  summary: document.querySelector("#summary"),
  tabFileCount: document.querySelector("#tab-file-count"),
  themeSetting: document.querySelector("#theme-setting")
};

const tabs = [
  { button: document.querySelector("#tab-convert"), panel: document.querySelector("#panel-convert") },
  { button: document.querySelector("#tab-history"), panel: document.querySelector("#panel-history") },
  { button: document.querySelector("#tab-settings"), panel: document.querySelector("#panel-settings") }
];
let jobs = [];
let history = [];
let settings = { ...DEFAULT_SETTINGS };
let loading = false;

function showStatus(message, kind = "") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.dataset.kind = kind;
}

function statusKey(status) {
  return status.toLowerCase().replace(/\.\.\./g, "").replace(/\s+/g, "-");
}

function makeFileBadge(filename) {
  const badge = document.createElement("span");
  badge.className = "file-badge";
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = getExtension(filename).slice(1).toUpperCase() || "FILE";
  return badge;
}

function renderJobs() {
  elements.fileList.replaceChildren();
  elements.fileCount.textContent = String(jobs.length);
  elements.tabFileCount.textContent = String(jobs.length);
  elements.headerSummary.textContent = jobs.length
    ? `${jobs.length} file${jobs.length === 1 ? "" : "s"} in your workspace`
    : "Private, on-device conversion";
  elements.emptyState.hidden = jobs.length > 0;
  const active = jobs.some((job) => ["Queued", "Converting...", "Downloading"].includes(job.status));
  const ready = jobs.filter((job) => job.status === "Ready");
  const selected = ready.filter((job) => job.selected);
  const failed = jobs.filter((job) => job.status === "Failed" && job.sourceAvailable);
  const completed = jobs.filter((job) => ["Saved", "Cancelled", "Ready to download"].includes(job.status));
  elements.clearListButton.disabled = !jobs.length || active;
  elements.convertAllButton.disabled = !ready.length || loading;
  elements.convertSelectedButton.disabled = !selected.length || loading;
  elements.retryFailedButton.disabled = !failed.length || loading;
  elements.cancelQueueButton.disabled = !active;
  elements.clearCompletedButton.disabled = !completed.length || active;

  for (const job of jobs) {
    const row = document.createElement("li");
    row.className = "file-row";

    const checkbox = document.createElement("input");
    checkbox.className = "file-select";
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(job.selected);
    checkbox.disabled = job.status !== "Ready";
    checkbox.setAttribute("aria-label", `Select ${job.filename}`);
    checkbox.addEventListener("change", async () => {
      job.selected = checkbox.checked;
      await saveJob(job);
      renderJobs();
    });

    const details = document.createElement("div");
    details.className = "file-details";
    const name = document.createElement("p");
    name.className = "file-name";
    name.textContent = job.filename;
    name.title = job.filename;
    const meta = document.createElement("p");
    meta.className = "file-meta";
    meta.textContent = `${formatBytes(job.size)} · ${job.extension.slice(1).toUpperCase()}${job.clipboardStatus ? ` · ${job.clipboardStatus}` : ""}${job.error ? ` · ${job.error}` : ""}`;
    meta.title = job.error || meta.textContent;
    details.append(name, meta);

    const status = document.createElement("span");
    status.className = "file-status";
    status.dataset.status = statusKey(job.status);
    status.textContent = job.status;
    status.title = job.error || job.status;

    const remove = document.createElement("button");
    remove.className = "remove-file";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = `Remove ${job.filename}`;
    remove.setAttribute("aria-label", `Remove ${job.filename}`);
    remove.disabled = ["Queued", "Converting...", "Downloading"].includes(job.status);
    remove.addEventListener("click", () => removeFile(job.id));
    row.append(checkbox, makeFileBadge(job.filename), details, status, remove);
    elements.fileList.append(row);
  }
  updateProgress();
}

function updateProgress() {
  const done = jobs.filter((job) => ["Saved", "Failed", "Cancelled", "Ready to download"].includes(job.status)).length;
  const active = jobs.find((job) => ["Converting...", "Downloading"].includes(job.status));
  const percent = jobs.length ? Math.round((done / jobs.length) * 100) : 0;
  elements.progressFill.style.width = `${percent}%`;
  elements.progressValue.textContent = `${percent}%`;
  elements.progressTrack.setAttribute("aria-valuenow", String(percent));
  elements.progressLabel.textContent = active
    ? `${active.status === "Downloading" ? "Saving" : "Converting"} ${active.filename}`
    : jobs.some((job) => job.status === "Queued")
      ? "Waiting for conversion"
      : jobs.length ? "Queue complete" : "Ready to convert";
  const succeeded = jobs.filter((job) => ["Saved", "Ready to download"].includes(job.status)).length;
  const failed = jobs.filter((job) => job.status === "Failed").length;
  elements.summary.textContent = jobs.length ? `${succeeded} successful · ${failed} failed` : "";
}

function renderHistory() {
  const query = elements.historySearch.value.trim().toLocaleLowerCase();
  const statusFilter = elements.historyStatus.value;
  const formatFilter = elements.historyFormat.value;
  const visible = history.filter((entry) => {
    const matchesQuery = !query || entry.filename.toLocaleLowerCase().includes(query);
    const matchesStatus = statusFilter === "all" || entry.status === statusFilter;
    const format = [".htm", ".html"].includes(entry.extension) ? "HTML" : entry.extension.slice(1).toUpperCase();
    const matchesFormat = formatFilter === "all" || format === formatFilter;
    return matchesQuery && matchesStatus && matchesFormat;
  });
  elements.historyList.replaceChildren();
  elements.historyEmpty.hidden = visible.length > 0;
  elements.historyEmpty.textContent = history.length ? "No history entries match these filters." : "No conversions yet.";

  for (const entry of visible) {
    const row = document.createElement("li");
    row.className = "history-row";
    const details = document.createElement("div");
    details.className = "history-details";
    const title = document.createElement("p");
    title.className = "history-title";
    title.textContent = entry.filename;
    title.title = entry.filename;
    const meta = document.createElement("p");
    meta.className = "history-meta";
    meta.textContent = `${new Date(entry.timestamp).toLocaleString()} · ${formatBytes(entry.size)} · ${entry.extension.slice(1).toUpperCase()}${entry.downloadStatus ? ` · ${entry.downloadStatus}` : ""}${entry.clipboardStatus ? ` · ${entry.clipboardStatus}` : ""}${entry.outputFilename ? ` · ${entry.outputFilename}` : ""}${entry.error ? ` · ${entry.error}` : ""}`;
    meta.title = entry.error || meta.textContent;
    details.append(title, meta);

    const status = document.createElement("span");
    status.className = "history-status";
    status.dataset.status = statusKey(entry.status);
    status.textContent = entry.status;

    const actions = document.createElement("span");
    actions.className = "history-actions";
    if (entry.status === "Ready to download" || (entry.status === "Failed" && entry.outputAvailable)) {
      const download = document.createElement("button");
      download.className = "history-download";
      download.type = "button";
      download.textContent = "Download";
      download.addEventListener("click", () => requestDownload(entry.jobId));
      actions.append(download);
    } else if (entry.status === "Failed" && entry.sourceAvailable) {
      const retry = document.createElement("button");
      retry.className = "history-download";
      retry.type = "button";
      retry.textContent = "Retry";
      retry.addEventListener("click", () => retryJob(entry.jobId));
      actions.append(retry);
    }

    const remove = document.createElement("button");
    remove.className = "remove-file";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Remove history entry";
    remove.setAttribute("aria-label", `Remove history entry for ${entry.filename}`);
    remove.addEventListener("click", async () => {
      await chrome.storage.local.remove(`${HISTORY_PREFIX}${entry.id}`);
      history = history.filter((item) => item.id !== entry.id);
      renderHistory();
    });
    actions.append(remove);
    row.append(makeFileBadge(entry.filename), details, status, actions);
    elements.historyList.append(row);
  }
}

function switchTab(index) {
  tabs.forEach(({ button, panel }, current) => {
    const active = current === index;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
    panel.hidden = !active;
  });
}

async function refreshState() {
  try {
    [jobs, history, settings] = await Promise.all([listJobs(), listHistory(), readSettings()]);
    renderJobs();
    renderHistory();
    applySettings();
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Could not load saved extension data.", "error");
  }
}

function applySettings() {
  document.documentElement.dataset.theme = settings.theme || DEFAULT_SETTINGS.theme;
  elements.themeSetting.value = settings.theme;
  elements.notificationsSetting.checked = settings.notifications;
  elements.autoDownloadSetting.checked = settings.automaticDownloads;
  elements.retentionSetting.value = String(settings.historyRetentionDays);
  elements.clipboardSetting.checked = settings.clipboardImport;
  elements.clipboardCopySetting.checked = settings.clipboardCopy;
}

function handleSettingsChange(changes) {
  updateSettings(changes).catch((error) =>
    showStatus(error instanceof Error ? error.message : "Could not save this preference.", "error")
  );
}

async function updateSettings(changes) {
  settings = { ...settings, ...changes };
  await saveSettings(settings);
  applySettings();
  if ("historyRetentionDays" in changes) {
    await pruneHistory(settings.historyRetentionDays);
    history = await listHistory();
    renderHistory();
  }
}

async function addFiles(fileList) {
  if (loading) return;
  loading = true;
  renderJobs();
  const added = [];
  let duplicates = 0;
  let unsupported = 0;
  let totalBytes = jobs
    .filter((job) => !["Saved", "Cancelled", "Ready to download"].includes(job.status) && job.sourceAvailable !== false)
    .reduce((sum, job) => sum + job.size, 0);
  const known = new Set(jobs.map((job) => job.identity));
  try {
    for (const file of fileList) {
      if (!isSupportedFile(file)) {
        unsupported += 1;
        continue;
      }
      const identity = fileIdentity(file);
      if (known.has(identity)) {
        duplicates += 1;
        continue;
      }
      if (totalBytes + file.size > MAX_SOURCE_BYTES) {
        throw new Error("Local retry storage is limited to 100 MiB. Convert or remove existing files before adding more.");
      }
      const id = crypto.randomUUID();
      const job = {
        id,
        identity,
        filename: file.name,
        extension: getExtension(file.name),
        size: file.size,
        lastModified: file.lastModified,
        createdAt: Date.now(),
        status: "Ready",
        selected: false,
        attempts: 0,
        sourceAvailable: true,
        error: "",
        downloadId: null,
        outputFilename: "",
        outputAvailable: false
      };
      await putBinary(id, file);
      try {
        await saveJob(job);
      } catch (error) {
        await deleteBinary(id);
        throw error;
      }
      jobs.push(job);
      known.add(identity);
      added.push(job);
      totalBytes += file.size;
    }
    renderJobs();
    const pieces = [];
    if (added.length) pieces.push(`${added.length} file${added.length === 1 ? "" : "s"} added`);
    if (duplicates) pieces.push(`${duplicates} duplicate${duplicates === 1 ? "" : "s"} skipped`);
    if (unsupported) pieces.push(`${unsupported} unsupported file${unsupported === 1 ? "" : "s"} skipped`);
    if (pieces.length) showStatus(`${pieces.join("; ")}.`);
    if (!pieces.length && !fileList.length) showStatus("No file objects were provided. Try Add files or drag documents into the popup.");
  } catch (error) {
    renderJobs();
    showStatus(error instanceof Error ? error.message : "Could not store the selected files locally.", "error");
  } finally {
    loading = false;
    elements.fileInput.value = "";
    renderJobs();
  }
}

async function queueJobs(selectedOnly) {
  const candidates = jobs.filter((job) => job.status === "Ready" && (!selectedOnly || job.selected));
  if (!candidates.length) return;
  loading = true;
  showStatus("");
  try {
    for (const job of candidates) {
      job.status = "Queued";
      job.selected = false;
      job.error = "";
      await saveJob(job);
    }
    await requestBackground("PROCESS_QUEUE");
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Could not start the conversion queue.", "error");
  } finally {
    loading = false;
    await refreshState();
  }
}

async function requestBackground(type, details = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...details });
  if (response?.error) throw new Error(response.error);
  return response;
}

async function requestDownload(jobId) {
  try {
    await requestBackground("DOWNLOAD_OUTPUT", { jobId });
    showStatus("Markdown download completed.", "success");
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Could not start the download.", "error");
  }
}

async function retryJob(id) {
  const job = jobs.find((item) => item.id === id);
  if (!job || job.status !== "Failed" || !job.sourceAvailable || loading) return;
  try {
    if (!await getBinary(job.id)) throw new Error("The original file is no longer available. Add it again to retry.");
    job.status = "Queued";
    job.error = "";
    job.downloadId = null;
    job.downloadStatus = "";
    job.selected = false;
    await saveJob(job);
    await requestBackground("PROCESS_QUEUE");
    showStatus(`Retrying ${job.filename}.`);
  } catch (error) {
    showStatus(error instanceof Error ? error.message : "Could not retry this file.", "error");
  }
}

async function removeFile(id) {
  const job = jobs.find((item) => item.id === id);
  if (!job || ["Queued", "Converting...", "Downloading"].includes(job.status)) return;
  await Promise.all([deleteBinary(id), deleteBinary(`output:${id}`), removeJob(id)]);
  jobs = jobs.filter((item) => item.id !== id);
  renderJobs();
}

async function cancelQueue() {
  for (const job of jobs) {
    if (job.status === "Queued") {
      job.status = "Cancelled";
      job.sourceAvailable = false;
      job.cancelRequested = true;
      await saveJob(job);
      await deleteBinary(job.id);
      await createHistoryEntry(job, "Cancelled", "Not downloaded");
    } else if (["Converting...", "Downloading"].includes(job.status)) {
      job.cancelRequested = true;
      await saveJob(job);
    }
  }
  await requestBackground("CANCEL_QUEUE");
  await refreshState();
  showStatus("Queued files cancelled. Any active file will finish safely.");
}

async function clearCompleted() {
  const completed = jobs.filter((job) => ["Saved", "Cancelled", "Ready to download"].includes(job.status));
  for (const job of completed) {
    await Promise.all([deleteBinary(job.id), deleteBinary(`output:${job.id}`), removeJob(job.id)]);
  }
  jobs = jobs.filter((job) => !completed.includes(job));
  renderJobs();
}

async function clearAllHistory() {
  if (!history.length) return;
  if (!confirm("Delete all conversion history? This cannot be undone.")) return;
  const keys = (await chrome.storage.local.get(null));
  const historyKeys = Object.keys(keys).filter((key) => key.startsWith(HISTORY_PREFIX));
  await chrome.storage.local.remove(historyKeys);
  history = [];
  renderHistory();
  showStatus("Conversion history cleared.");
}

elements.addFilesButton.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
elements.convertAllButton.addEventListener("click", () => queueJobs(false));
elements.convertSelectedButton.addEventListener("click", () => queueJobs(true));
elements.retryFailedButton.addEventListener("click", async () => {
  const failed = jobs.filter((job) => job.status === "Failed" && job.sourceAvailable);
  for (const job of failed) await retryJob(job.id);
});
elements.clearListButton.addEventListener("click", async () => {
  if (jobs.some((job) => ["Queued", "Converting...", "Downloading"].includes(job.status))) return;
  await Promise.all(jobs.map((job) => Promise.all([
    deleteBinary(job.id),
    deleteBinary(`output:${job.id}`),
    removeJob(job.id)
  ])));
  jobs = [];
  renderJobs();
  showStatus("File list cleared.");
});
elements.cancelQueueButton.addEventListener("click", () => cancelQueue().catch((error) =>
  showStatus(error instanceof Error ? error.message : "Could not cancel queued conversions.", "error")
));
elements.clearCompletedButton.addEventListener("click", clearCompleted);
elements.clearHistoryButton.addEventListener("click", clearAllHistory);
elements.settingsClearHistory.addEventListener("click", clearAllHistory);
elements.historySearch.addEventListener("input", renderHistory);
elements.historyStatus.addEventListener("change", renderHistory);
elements.historyFormat.addEventListener("change", renderHistory);
elements.themeSetting.addEventListener("change", () => handleSettingsChange({ theme: elements.themeSetting.value }));
elements.notificationsSetting.addEventListener("change", () => handleSettingsChange({ notifications: elements.notificationsSetting.checked }));
elements.autoDownloadSetting.addEventListener("change", () => handleSettingsChange({ automaticDownloads: elements.autoDownloadSetting.checked }));
elements.retentionSetting.addEventListener("change", () => handleSettingsChange({ historyRetentionDays: Number(elements.retentionSetting.value) }));
elements.clipboardSetting.addEventListener("change", () => handleSettingsChange({ clipboardImport: elements.clipboardSetting.checked }));
elements.clipboardCopySetting.addEventListener("change", () => handleSettingsChange({ clipboardCopy: elements.clipboardCopySetting.checked }));
elements.settingsShortcut.addEventListener("click", () => switchTab(2));
tabs.forEach(({ button }, index) => button.addEventListener("click", () => switchTab(index)));

for (const eventName of ["dragenter", "dragover"]) {
  elements.pasteZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.pasteZone.classList.add("is-dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  elements.pasteZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.pasteZone.classList.remove("is-dragging");
  });
}
elements.pasteZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));
elements.pasteZone.addEventListener("click", () => elements.pasteZone.focus());
elements.pasteZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    elements.fileInput.click();
  }
});
document.addEventListener("paste", (event) => {
  if (!settings.clipboardImport) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return;
  const files = filesFromPaste(event);
  if (!files.length) {
    showStatus("Clipboard data did not include file contents. Windows Explorer may expose only clipboard file references; use Add files or drag and drop.");
    return;
  }
  event.preventDefault();
  elements.pasteZone.classList.add("is-dragging");
  window.setTimeout(() => elements.pasteZone.classList.remove("is-dragging"), 500);
  addFiles(files);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !Object.keys(changes).some((key) =>
    key === "settings" || key.startsWith(JOB_PREFIX) || key.startsWith(HISTORY_PREFIX)
  )) return;
  refreshState();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshState();
});

refreshState().then(() => requestBackground("PROCESS_QUEUE").catch((error) =>
  showStatus(error instanceof Error ? error.message : "Could not resume saved conversions.", "error")
));
