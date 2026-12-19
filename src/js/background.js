import {
  createHistoryEntry,
  DEFAULT_SETTINGS,
  deleteBinary,
  getBinary,
  listJobs,
  pruneHistory,
  readSettings,
  saveHistory,
  saveJob
} from "./utils/storage.js";

const OFFSCREEN_URL = "offscreen.html";
let creatingOffscreen;

async function hasOffscreenDocument() {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_URL);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl]
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument() {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_URL);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl]
  });
  if (contexts.length) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ["BLOBS", "DOM_PARSER", "CLIPBOARD"],
      justification: "Convert local documents using DOM-based libraries, copy Markdown to the clipboard, and create downloads."
    }).finally(() => { creatingOffscreen = undefined; });
  }
  await creatingOffscreen;
}

async function sendToOffscreen(message) {
  await ensureOffscreenDocument();
  const response = await chrome.runtime.sendMessage({ ...message, target: "offscreen" });
  if (response?.error) throw new Error(response.error);
  return response;
}

async function updateHistory(job, updates) {
  if (!job.historyId) return;
  const key = `history:${job.historyId}`;
  const history = (await chrome.storage.local.get(key))[key];
  if (history) await saveHistory({ ...history, ...updates });
}

function waitForDownload(downloadId) {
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

async function downloadAndTrack(job, url, createHistory) {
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
  }
}

async function handleOffscreenRequest(message) {
  switch (message.type) {
    case "OFFSCREEN_LIST_JOBS":
      return listJobs();
    case "OFFSCREEN_SAVE_JOB":
      return saveJob(message.job);
    case "OFFSCREEN_READ_SETTINGS":
      return readSettings();
    case "OFFSCREEN_GET_HISTORY": {
      const key = `history:${message.id}`;
      return (await chrome.storage.local.get(key))[key] ?? null;
    }
    case "OFFSCREEN_SAVE_HISTORY":
      return saveHistory(message.entry);
    case "OFFSCREEN_CREATE_HISTORY":
      return createHistoryEntry(message.job, message.status, message.downloadStatus, message.error);
    case "OFFSCREEN_PRUNE_HISTORY":
      return pruneHistory(message.retentionDays);
    case "OFFSCREEN_DOWNLOAD":
      return downloadAndTrack(message.job, message.url, message.createHistory);
    default:
      throw new Error("Unknown offscreen request.");
  }
}

async function recoverJobs() {
  for (const job of await listJobs()) {
    if (!["Converting...", "Downloading"].includes(job.status)) continue;
    if (job.downloadId) {
      const [download] = await chrome.downloads.search({ id: job.downloadId });
      if (download?.state === "complete") {
        job.status = "Saved";
        job.downloadStatus = "Complete";
        job.outputFilename = download.filename.split(/[\\/]/).pop();
        job.sourceAvailable = false;
        await updateHistory(job, { status: "Saved", downloadStatus: "Complete", outputFilename: job.outputFilename });
        await deleteBinary(job.id);
        await deleteBinary(`output:${job.id}`);
        await saveJob(job);
        continue;
      }
      if (download?.state === "in_progress") {
        job.status = "Downloading";
        await saveJob(job);
        continue;
      }
      if (download?.state === "interrupted") {
        job.status = "Failed";
        job.error = download.error || "Chrome interrupted the download.";
        job.downloadStatus = "Interrupted";
        job.sourceAvailable = Boolean(await getBinary(job.id));
        await updateHistory(job, { status: "Failed", downloadStatus: "Interrupted", error: job.error });
        await saveJob(job);
        continue;
      }
      if (job.status === "Downloading") {
        job.status = "Failed";
        job.downloadStatus = "Interrupted";
        job.error = "Chrome no longer has a record of this download.";
        job.sourceAvailable = Boolean(await getBinary(job.id));
        await updateHistory(job, { status: "Failed", downloadStatus: "Interrupted", error: job.error });
        await saveJob(job);
        continue;
      }
    }
    job.status = "Queued";
    await saveJob(job);
  }
}

async function startQueue() {
  if (!await hasOffscreenDocument()) await recoverJobs();
  if ((await listJobs()).some((job) => job.status === "Queued")) {
    await sendToOffscreen({ type: "PROCESS_QUEUE" });
  }
}

async function handleDownloadChange(delta) {
  if (!delta.state || !["complete", "interrupted"].includes(delta.state.current)) return;
  const job = (await listJobs()).find((item) => item.downloadId === delta.id);
  if (!job) return;
  const [download] = await chrome.downloads.search({ id: delta.id });
  if (!download) return;
  if (download.state === "complete") {
    job.status = "Saved";
    job.downloadStatus = "Complete";
    job.outputFilename = download.filename.split(/[\\/]/).pop();
    job.error = "";
    job.sourceAvailable = false;
    await deleteBinary(job.id);
    await deleteBinary(`output:${job.id}`);
  } else {
    job.status = "Failed";
    job.downloadStatus = "Interrupted";
    job.error = download.error || "Chrome interrupted the download.";
  }
  await saveJob(job);
  await updateHistory(job, {
    status: job.status,
    downloadStatus: job.downloadStatus,
    outputFilename: job.outputFilename,
    error: job.error
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target === "background" && message.type?.startsWith("OFFSCREEN_")) {
    handleOffscreenRequest(message).then(
      (result) => sendResponse({ result }),
      (error) => sendResponse({ error: error instanceof Error ? error.message : "Background operation failed." })
    );
    return true;
  }
  if (message?.target === "offscreen" || !message?.type) return false;
  (async () => {
    if (message.type === "PROCESS_QUEUE") {
      await startQueue();
      return { accepted: true };
    }
    if (message.type === "DOWNLOAD_OUTPUT") {
      await sendToOffscreen({ type: "DOWNLOAD_OUTPUT", jobId: message.jobId });
      return { accepted: true };
    }
    if (message.type === "CANCEL_QUEUE") {
      await sendToOffscreen({ type: "CANCEL_QUEUE" });
      return { accepted: true };
    }
    if (message.type === "BATCH_COMPLETE") {
      const { settings: savedSettings } = await chrome.storage.local.get("settings");
      const settings = { ...DEFAULT_SETTINGS, ...(savedSettings || {}) };
      if (!settings.notifications) return { accepted: true };
      const { succeeded, failed } = message;
      await chrome.notifications.create({
        type: "basic",
        iconUrl: "icons/icon-128.png",
        title: "Markdown Converter",
        message: failed
          ? `${succeeded} saved, ${failed} failed.`
          : `${succeeded} file${succeeded === 1 ? "" : "s"} converted successfully.`,
        priority: 0
      });
      return { accepted: true };
    }
    return { error: "Unknown background request." };
  })().then(sendResponse).catch((error) =>
    sendResponse({ error: error instanceof Error ? error.message : "Background processing failed." })
  );
  return true;
});

chrome.downloads.onChanged.addListener((delta) => {
  handleDownloadChange(delta).catch((error) => console.error("Could not update download history:", error));
});

chrome.runtime.onStartup.addListener(() => {
  startQueue().catch((error) => console.error("Could not resume the conversion queue:", error));
});

chrome.runtime.onInstalled.addListener(() => {
  startQueue().catch((error) => console.error("Could not resume the conversion queue:", error));
});
