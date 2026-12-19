import { convertFile } from "./converters/index.js";
import {
  createHistoryEntry,
  deleteBinary,
  getBinary,
  listJobs,
  pruneHistory,
  putBinary,
  readSettings,
  saveHistory,
  saveJob
} from "./utils/storage.js";

let processing = false;
let stopAfterCurrent = false;

async function updateHistory(job, changes) {
  if (!job.historyId) return;
  const key = `history:${job.historyId}`;
  const history = (await chrome.storage.local.get(key))[key];
  if (history) await saveHistory({ ...history, ...changes });
}

async function waitForDownload(downloadId) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, item) => {
      if (settled) return;
      settled = true;
      chrome.downloads.onChanged.removeListener(onChanged);
      if (error) reject(error);
      else resolve(item);
    };
    const onChanged = (delta) => {
      if (delta.id !== downloadId || !["complete", "interrupted"].includes(delta.state?.current)) return;
      chrome.downloads.search({ id: downloadId })
        .then(([item]) => item?.state === "complete"
          ? finish(null, item)
          : finish(new Error(item?.error || "Chrome interrupted the download.")))
        .catch(finish);
    };
    chrome.downloads.onChanged.addListener(onChanged);
    chrome.downloads.search({ id: downloadId }).then(([item]) => {
      if (!item) finish(new Error("Chrome could not verify the download."));
      else if (item.state === "complete") finish(null, item);
      else if (item.state === "interrupted") finish(new Error(item.error || "Chrome interrupted the download."));
    }).catch(finish);
  });
}

async function downloadAndTrack(job, blob, createHistory) {
  const url = URL.createObjectURL(blob);
  try {
    const downloadId = await chrome.downloads.download({
      url,
      filename: job.outputFilename || `${job.filename}.md`,
      saveAs: false,
      conflictAction: "uniquify"
    });
    job.downloadId = downloadId;
    job.status = "Downloading";
    job.downloadStatus = "In progress";
    await saveJob(job);
    if (createHistory) {
      const history = await createHistoryEntry(job, "Downloading", "In progress");
      job.historyId = history.id;
    }
    await saveJob(job);
    await updateHistory(job, { status: "Downloading", downloadStatus: "In progress", downloadId });

    const item = await waitForDownload(downloadId);
    job.status = "Saved";
    job.downloadStatus = "Complete";
    job.outputFilename = item.filename;
    job.error = "";
    job.sourceAvailable = false;
    job.outputAvailable = false;
    await saveJob(job);
    await updateHistory(job, {
      status: "Saved",
      downloadStatus: "Complete",
      outputFilename: item.filename,
      downloadId,
      error: "",
      outputAvailable: false
    });
    await deleteBinary(job.id);
    await deleteBinary(`output:${job.id}`);
    return true;
  } catch (error) {
    job.status = "Failed";
    job.downloadStatus = job.downloadId ? "Interrupted" : "Not started";
    job.error = error instanceof Error ? error.message : "Chrome could not save the Markdown file.";
    await saveJob(job);
    if (createHistory && !job.historyId) {
      const history = await createHistoryEntry(job, "Failed", job.downloadStatus, job.error);
      job.historyId = history.id;
    }
    await saveJob(job);
    await updateHistory(job, {
      status: "Failed",
      downloadStatus: job.downloadStatus,
      downloadId: job.downloadId ?? null,
      error: job.error,
      outputAvailable: Boolean(job.outputAvailable)
    });
    return false;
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
  await downloadAndTrack(job, output, false);
  await pruneHistory(settings.historyRetentionDays);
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

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.values(changes).some((change) => change.newValue?.status === "Queued")) {
    runQueue().catch((error) => console.error("Could not process newly queued files:", error));
  }
});

runQueue().catch((error) => console.error("Could not resume saved conversions:", error));
