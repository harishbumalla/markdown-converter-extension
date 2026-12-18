import "../css/style.css";
import { convertFile, getFileExtension } from "./converters/index.js";

const elements = {
  browseButton: document.querySelector("#browse-button"),
  clearButton: document.querySelector("#clear-button"),
  convertButton: document.querySelector("#convert-button"),
  dropzone: document.querySelector("#dropzone"),
  emptyState: document.querySelector("#empty-state"),
  fileCount: document.querySelector("#file-count"),
  fileInput: document.querySelector("#file-input"),
  fileList: document.querySelector("#file-list"),
  progressFill: document.querySelector("#progress-fill"),
  progressLabel: document.querySelector("#progress-label"),
  progressTrack: document.querySelector("#progress-track"),
  progressValue: document.querySelector("#progress-value"),
  statusMessage: document.querySelector("#status-message"),
  summary: document.querySelector("#summary")
};

const files = [];
const fileKeys = new Set();
let converting = false;

function fileKey(file) {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}

function render() {
  elements.fileList.replaceChildren();
  elements.fileCount.textContent = String(files.length);
  elements.emptyState.hidden = files.length > 0;
  elements.clearButton.disabled = files.length === 0 || converting;
  elements.convertButton.disabled = files.length === 0 || converting;

  for (const entry of files) {
    const row = document.createElement("li");
    row.className = "file-row";

    const badge = document.createElement("span");
    badge.className = "file-badge";
    badge.textContent = getFileExtension(entry.file.name).slice(1).toUpperCase() || "FILE";
    badge.setAttribute("aria-hidden", "true");

    const details = document.createElement("div");
    const name = document.createElement("p");
    name.className = "file-name";
    name.textContent = entry.file.name;
    name.title = entry.error || entry.file.name;
    const meta = document.createElement("p");
    meta.className = "file-meta";
    meta.textContent = entry.error
      ? `${formatBytes(entry.file.size)} · ${entry.error}`
      : `${formatBytes(entry.file.size)} · ${getFileExtension(entry.file.name).toUpperCase().slice(1) || "Unknown format"}`;
    details.append(name, meta);

    const status = document.createElement("span");
    status.className = "file-status";
    status.dataset.status = entry.status.toLowerCase().replace("...", "");
    status.textContent = entry.status;
    status.title = entry.error || entry.status;
    row.append(badge, details, status);
    elements.fileList.append(row);
  }
}

function setProgress(completed, total) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  elements.progressFill.style.width = `${percent}%`;
  elements.progressValue.textContent = `${percent}%`;
  elements.progressTrack.setAttribute("aria-valuenow", String(percent));
  elements.progressLabel.textContent = converting
    ? (completed >= total ? "Finishing…" : `Converting ${completed + 1} of ${total}…`)
    : (total ? "Conversion complete" : "Ready when you are");
}

function addFiles(fileList) {
  let added = 0;
  let duplicates = 0;
  for (const file of fileList) {
    const key = fileKey(file);
    if (fileKeys.has(key)) {
      duplicates += 1;
      continue;
    }
    fileKeys.add(key);
    files.push({ file, status: "Ready", error: "" });
    added += 1;
  }
  render();
  if (added) {
    elements.statusMessage.dataset.kind = "";
    elements.statusMessage.textContent = `${added} file${added === 1 ? "" : "s"} added${duplicates ? `; ${duplicates} duplicate${duplicates === 1 ? "" : "s"} skipped` : ""}.`;
  } else if (duplicates) {
    elements.statusMessage.dataset.kind = "";
    elements.statusMessage.textContent = `${duplicates === 1 ? "That file is" : "Those files are"} already in the list.`;
  }
  elements.fileInput.value = "";
}

function waitForDownload(downloadId) {
  return new Promise((resolve, reject) => {
    const finish = (error, item) => {
      chrome.downloads.onChanged.removeListener(onChanged);
      if (error) reject(error);
      else resolve(item);
    };

    const onChanged = (delta) => {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === "complete") {
        chrome.downloads.search({ id: downloadId }).then(([item]) => finish(null, item)).catch(finish);
      } else if (delta.state?.current === "interrupted") {
        chrome.downloads.search({ id: downloadId }).then(([item]) => {
          finish(new Error(item?.error || "Chrome interrupted the download."));
        }).catch(finish);
      }
    };

    chrome.downloads.onChanged.addListener(onChanged);
    chrome.downloads.search({ id: downloadId }).then(([item]) => {
      if (!item) finish(new Error("Chrome could not verify the download."));
      else if (item.state === "complete") finish(null, item);
      else if (item.state === "interrupted") finish(new Error(item.error || "Chrome interrupted the download."));
    }).catch(finish);
  });
}

async function downloadMarkdown(filename, markdown) {
  if (!chrome?.downloads?.download || !chrome?.downloads?.onChanged) {
    throw new Error("The Chrome Downloads API is unavailable. Reload the extension and try again.");
  }

  const blobUrl = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  try {
    const downloadId = await chrome.downloads.download({
      url: blobUrl,
      filename: `${filename}.md`,
      saveAs: false,
      conflictAction: "uniquify"
    });
    return await waitForDownload(downloadId);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

async function convertBatch() {
  if (converting || !files.length) return;
  converting = true;
  elements.statusMessage.dataset.kind = "";
  elements.statusMessage.textContent = "";
  elements.summary.textContent = "";
  elements.progressFill.style.width = "0%";
  elements.progressValue.textContent = "0%";
  elements.progressTrack.setAttribute("aria-valuenow", "0");
  render();

  let successCount = 0;
  let failureCount = 0;
  const total = files.length;
  for (let index = 0; index < total; index += 1) {
    const entry = files[index];
    entry.status = "Converting...";
    entry.error = "";
    render();
    elements.progressLabel.textContent = `Converting ${index + 1} of ${total}…`;
    try {
      const markdown = await convertFile(entry.file);
      if (!markdown.trim()) throw new Error("Conversion produced no Markdown content.");
      const download = await downloadMarkdown(entry.file.name, markdown);
      entry.status = "Saved";
      entry.savedAs = download.filename;
      successCount += 1;
    } catch (error) {
      entry.status = "Failed";
      entry.error = error instanceof Error ? error.message : "An unexpected conversion error occurred.";
      failureCount += 1;
    }
    render();
    setProgress(index + 1, total);
  }

  converting = false;
  render();
  setProgress(total, total);
  elements.summary.textContent = `${successCount} saved · ${failureCount} failed`;
  elements.statusMessage.dataset.kind = failureCount ? (successCount ? "" : "error") : "success";
  elements.statusMessage.textContent = failureCount
    ? `Finished with ${successCount} saved and ${failureCount} failed. Failed files show details on hover.`
    : `Complete — ${successCount} Markdown file${successCount === 1 ? "" : "s"} downloaded to your Downloads folder.`;
}

elements.browseButton.addEventListener("click", () => elements.fileInput.click());
elements.dropzone.addEventListener("click", (event) => {
  if (event.target === elements.fileInput || event.target.closest("button")) return;
  elements.fileInput.click();
});
elements.dropzone.addEventListener("keydown", (event) => {
  if (event.target !== elements.dropzone) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    elements.fileInput.click();
  }
});
elements.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
elements.convertButton.addEventListener("click", convertBatch);
elements.clearButton.addEventListener("click", () => {
  if (converting) return;
  files.length = 0;
  fileKeys.clear();
  elements.statusMessage.textContent = "";
  elements.statusMessage.dataset.kind = "";
  elements.summary.textContent = "";
  elements.progressFill.style.width = "0%";
  elements.progressValue.textContent = "0%";
  elements.progressTrack.setAttribute("aria-valuenow", "0");
  setProgress(0, 0);
  render();
});

for (const eventName of ["dragenter", "dragover"]) {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.add("is-dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.remove("is-dragging");
  });
}
elements.dropzone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));

render();
