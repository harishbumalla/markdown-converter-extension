export const SUPPORTED_EXTENSIONS = new Set([".pdf", ".docx", ".pptx", ".xlsx", ".xls", ".html", ".htm", ".csv"]);

export function getExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot < 0 ? "" : filename.slice(dot).toLowerCase();
}

export function isSupportedFile(file) {
  return SUPPORTED_EXTENSIONS.has(getExtension(file.name || ""));
}

export function fileIdentity(file) {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type || ""}`;
}

export function filesFromPaste(event) {
  const files = [];
  const seen = new Set();
  for (const file of event.clipboardData?.files || []) {
    if (file && !seen.has(file)) {
      seen.add(file);
      files.push(file);
    }
  }
  for (const item of event.clipboardData?.items || []) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file && !seen.has(file)) {
      seen.add(file);
      files.push(file);
    }
  }
  return files;
}

export function formatBytes(bytes) {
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
