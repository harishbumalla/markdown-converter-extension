import mammoth from "mammoth";
import { normalizeMarkdown } from "../utils/markdown.js";
import { createTurndownService } from "../utils/turndown.js";

export async function convertDocx(arrayBuffer) {
  const result = await mammoth.convertToHtml({ arrayBuffer, buffer: new Uint8Array(arrayBuffer) });
  const turndown = createTurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    codeBlockStyle: "fenced"
  });

  const content = turndown.turndown(result.value);
  if (!content.trim()) {
    const warnings = result.messages.filter((message) => message.type === "warning").length;
    if (warnings) {
      throw new Error(`No document text could be extracted; Mammoth reported ${warnings} conversion warning(s).`);
    }
    throw new Error("The Word document contains no readable text.");
  }

  const warnings = result.messages
    .filter((message) => message.type === "warning")
    .map((message) => `- ${message.message}`);
  const notes = warnings.length ? `\n\n> **Conversion notes**\n>\n${warnings.map((line) => `> ${line}`).join("\n")}` : "";
  return normalizeMarkdown(`${content}${notes}`);
}
