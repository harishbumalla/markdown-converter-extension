import { normalizeMarkdown } from "../utils/markdown.js";
import { createTurndownService } from "../utils/turndown.js";

export function htmlToMarkdown(html) {
  const document = new DOMParser().parseFromString(html, "text/html");
  const body = document.body;
  if (!body?.textContent?.trim() && !body?.querySelector("table, img, hr")) {
    throw new Error("The HTML file does not contain readable content.");
  }

  const turndown = createTurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "_"
  });
  const markdown = normalizeMarkdown(turndown.turndown(body.innerHTML));
  if (markdown.trim() === "") throw new Error("The HTML file did not produce Markdown content.");
  return markdown;
}
