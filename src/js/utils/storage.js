export const JOB_PREFIX = "job:";
export const HISTORY_PREFIX = "history:";
export const SETTINGS_KEY = "settings";
export const DEFAULT_SETTINGS = Object.freeze({
  theme: "dark",
  notifications: true,
  automaticDownloads: true,
  historyRetentionDays: 90,
  clipboardImport: true,
  clipboardCopy: true
});
export const MAX_SOURCE_BYTES = 100 * 1024 * 1024;
export const MAX_HISTORY_ITEMS = 500;

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("markdown-converter-v2", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("files");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error(`Could not open local file storage: ${request.error?.message || "unknown error"}`));
});

function runTransaction(storeName, mode, action) {
  return database.then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const request = action(store);
    let result;
    if (request) {
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(new Error(`Local file storage failed: ${request.error?.message || "unknown error"}`));
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(new Error(`Local file storage failed: ${transaction.error?.message || "unknown error"}`));
    transaction.onabort = () => reject(new Error(`Local file storage was interrupted: ${transaction.error?.message || "unknown error"}`));
  }));
}

export function putBinary(key, value) {
  return runTransaction("files", "readwrite", (store) => store.put(value, key));
}

export function getBinary(key) {
  return runTransaction("files", "readonly", (store) => store.get(key));
}

export function deleteBinary(key) {
  return runTransaction("files", "readwrite", (store) => store.delete(key));
}

export function listJobs() {
  return chrome.storage.local.get(null).then((values) =>
    Object.entries(values)
      .filter(([key]) => key.startsWith(JOB_PREFIX))
      .map(([, job]) => job)
      .sort((left, right) => left.createdAt - right.createdAt)
  );
}

export function saveJob(job) {
  return chrome.storage.local.set({ [`${JOB_PREFIX}${job.id}`]: job });
}

export function removeJob(id) {
  return chrome.storage.local.remove(`${JOB_PREFIX}${id}`);
}

export async function listHistory() {
  const values = await chrome.storage.local.get(null);
  return Object.entries(values)
    .filter(([key]) => key.startsWith(HISTORY_PREFIX))
    .map(([, entry]) => entry)
    .sort((left, right) => right.timestamp - left.timestamp);
}

export function saveHistory(entry) {
  return chrome.storage.local.set({ [`${HISTORY_PREFIX}${entry.id}`]: entry });
}

export function readSettings() {
  return chrome.storage.local.get(SETTINGS_KEY).then(({ [SETTINGS_KEY]: settings }) => ({
    ...DEFAULT_SETTINGS,
    ...(settings || {})
  }));
}

export function saveSettings(settings) {
  return chrome.storage.local.set({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...settings } });
}

export async function pruneHistory(retentionDays) {
  const entries = await listHistory();
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const expired = entries.filter((entry) => entry.timestamp < cutoff);
  const excess = entries.slice(MAX_HISTORY_ITEMS);
  const removeIds = new Set([...expired, ...excess].map((entry) => entry.id));
  if (removeIds.size) {
    await chrome.storage.local.remove([...removeIds].map((id) => `${HISTORY_PREFIX}${id}`));
  }
}

export function createHistoryEntry(job, status, downloadStatus, error = "") {
  const id = `${job.id}:${job.attempts || 1}`;
  const entry = {
    id,
    jobId: job.id,
    filename: job.filename,
    extension: job.extension,
    size: job.size,
    timestamp: Date.now(),
    status,
    downloadStatus,
    outputFilename: job.outputFilename || "",
    outputAvailable: Boolean(job.outputAvailable),
    clipboardStatus: job.clipboardStatus || "",
    downloadId: job.downloadId ?? null,
    error,
    sourceAvailable: status === "Failed" && Boolean(job.sourceAvailable)
  };
  return saveHistory(entry).then(() => entry);
}
