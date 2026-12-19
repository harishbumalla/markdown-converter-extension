export function copyMarkdownToClipboard(markdown, document = globalThis.document) {
  // Offscreen documents cannot receive focus, so the async Clipboard API fails.
  const buffer = document.createElement("textarea");
  buffer.value = markdown;
  buffer.setAttribute("aria-hidden", "true");
  buffer.style.position = "fixed";
  buffer.style.opacity = "0";
  document.body.append(buffer);
  try {
    buffer.select();
    if (!document.execCommand("copy")) throw new Error("Chrome could not copy Markdown to the clipboard.");
  } finally {
    buffer.remove();
  }
}
