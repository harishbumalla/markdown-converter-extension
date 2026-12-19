import { convertFile } from "./converters/index.js";
import { copyMarkdownToClipboard } from "./utils/clipboard.js";
import { deleteBinary, getBinary, putBinary } from "./utils/storage.js";

let processing = false;
let stopAfterCurrent = false;

async function requestBackground(type, details = {}) {
  const response = await chrome.runtime.sendMessage({
    target: "background",
    type,
    ...details
  });
  if (response?.error) throw new Error(response.error);
  if (!response) throw new Error("The background service worker did not respond.");
  return response.result;
}

const listJobs = () => requestBackground("OFFSCREEN_LIST_JOBS");
const saveJob = (job) => requestBackground("OFFSCREEN_SAVE_JOB", { job });
const readSettings = () => requestBackground("OFFSCREEN_READ_SETTINGS");
const saveHistory = (entry) => requestBackground("OFFSCREEN_SAVE_HISTORY", { entry });
const createHistoryEntry = (job, status, downloadStatus, error) =>
  requestBackground("OFFSCREEN_CREATE_HISTORY", { job, status, downloadStatus, error });
const pruneHistory = (retentionDays) =>
  requestBackground("OFFSCREEN_PRUNE_HISTORY", { retentionDays });

async function updateHistory(job, changes) {
  if (!job.historyId) return;
  const history = await requestBackground("OFFSCREEN_GET_HISTORY", { id: job.historyId });
  if (history) await saveHistory({ ...history, ...changes });
}

async function downloadAndTrack(job, blob, createHistory) {
  const url = URL.createObjectURL(blob);
  try {
    return await requestBackground("OFFSCREEN_DOWNLOAD", { job, url, createHistory });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function processJob(job) {
  job.status = "Converting...";
  job.error = "";
  job.downloadId = null;
  job.historyId = "";
  job.attempts = (job.attempts || 0) + 1;
  await saveJob(job);
  const source = await getBinary(job.id);
  if (!source) {
    job.sourceAvailable = false;
    throw new Error("The source file is no longer available. Add it again to retry.");
  }
  const markdown = await convertFile(source);
  if (!markdown.trim()) throw new Error("Conversion produced no Markdown content.");

  job.outputFilename = `${job.filename}.md`;
  const output = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const settings = await readSettings();
  job.clipboardStatus = "";
  if (settings.clipboardCopy) {
    try {
      copyMarkdownToClipboard(markdown);
      job.clipboardStatus = "Copied to clipboard";
    } catch (error) {
      job.clipboardStatus = "Clipboard copy failed";
      console.error("Could not copy converted Markdown to the clipboard:", error);
    }
  }
  if (settings.automaticDownloads) {
    return downloadAndTrack(job, output, true);
  }

  await putPendingOutput(job, output);
  job.status = "Ready to download";
  job.downloadStatus = "Not started";
  job.sourceAvailable = false;
  job.outputAvailable = true;
  job.error = "";
  await deleteBinary(job.id);
  const history = await createHistoryEntry(job, job.status, job.downloadStatus);
  job.historyId = history.id;
  await saveJob(job);
  await pruneHistory(settings.historyRetentionDays);
  return true;
}

async function putPendingOutput(job, output) {
  await putBinary(`output:${job.id}`, output);
}

async function runQueue() {
  if (processing) return;
  processing = true;
  stopAfterCurrent = false;
  let succeeded = 0;
  let failed = 0;
  try {
    while (!stopAfterCurrent) {
      const jobs = await listJobs();
      const job = jobs.find((entry) => entry.status === "Queued" && !entry.cancelRequested);
      if (!job) break;
      try {
        const ok = await processJob(job);
        if (ok) succeeded += 1;
        else failed += 1;
      } catch (error) {
        job.status = "Failed";
        job.downloadStatus = "Not started";
        job.error = error instanceof Error ? error.message : "An unexpected conversion error occurred.";
        try {
          await saveJob(job);
          const history = await createHistoryEntry(job, "Failed", job.downloadStatus, job.error);
          job.historyId = history.id;
          await saveJob(job);
          const settings = await readSettings();
          await pruneHistory(settings.historyRetentionDays);
        } catch (storageError) {
          console.error("Could not record a conversion failure:", storageError);
        }
        failed += 1;
      }
    }
  } finally {
    processing = false;
    const pending = (await listJobs()).some((job) => job.status === "Queued" && !job.cancelRequested);
    if (pending) queueMicrotask(() => runQueue().catch((error) => console.error("Queue recovery failed:", error)));
    if (succeeded || failed) {
      chrome.runtime.sendMessage({ type: "BATCH_COMPLETE", succeeded, failed }).catch(() => {});
    }
  }
}

async function downloadPendingOutput(jobId) {
  const job = (await listJobs()).find((entry) => entry.id === jobId);
  if (!job || !["Ready to download", "Failed"].includes(job.status) || !job.outputAvailable) {
    throw new Error("This Markdown output is no longer available.");
  }
  const output = await getBinary(`output:${job.id}`);
  if (!output) throw new Error("The generated Markdown file is no longer available.");
  job.downloadId = null;
  job.error = "";
  const settings = await readSettings();
  const saved = await downloadAndTrack(job, output, false);
  await pruneHistory(settings.historyRetentionDays);
  if (!saved) {
    const updated = (await listJobs()).find((entry) => entry.id === job.id);
    throw new Error(updated?.error || "Chrome could not save the Markdown file.");
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== "offscreen") return false;
  if (message.type === "PROCESS_QUEUE") {
    runQueue().catch((error) => console.error("Queue processing failed:", error));
    sendResponse({ accepted: true });
    return false;
  }
  if (message.type === "CANCEL_QUEUE") {
    stopAfterCurrent = true;
    sendResponse({ accepted: true });
    return false;
  }
  if (message.type === "DOWNLOAD_OUTPUT") {
    downloadPendingOutput(message.jobId).then(
      () => sendResponse({ accepted: true }),
      (error) => sendResponse({ error: error instanceof Error ? error.message : "Could not download the Markdown file." })
    );
    return true;
  }
  return false;
});

runQueue().catch((error) => console.error("Could not resume saved conversions:", error));
