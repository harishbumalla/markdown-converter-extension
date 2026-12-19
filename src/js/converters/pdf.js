import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { normalizeMarkdown } from "../utils/markdown.js";
import { ensurePromiseWithResolvers } from "../utils/promise.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function extractPageText(items) {
  let output = "";
  let previousY;
  let previousEndX;
  let previousText = "";

  for (const item of items) {
    if (!("str" in item)) continue;
    const text = item.str;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? previousY;
    if (!text) {
      if (item.hasEOL && output && !output.endsWith("\n")) output += "\n";
      continue;
    }

    if (output && previousY !== undefined && y !== undefined && Math.abs(y - previousY) > 2.5) {
      output = `${output.trimEnd()}\n`;
    } else if (output && previousEndX !== undefined && x - previousEndX > 2 && !/\s$/.test(output) && !/^\s/.test(text)) {
      output += " ";
    } else if (output && !previousText && !/^\s/.test(text)) {
      output += " ";
    }
    output += text;
    if (item.hasEOL) output += "\n";
    previousY = y;
    previousEndX = x + (item.width ?? 0);
    previousText = text;
  }
  return output.trim();
}

export async function convertPdf(arrayBuffer) {
  ensurePromiseWithResolvers();
  const document = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(`## Page ${pageNumber}\n\n${extractPageText(content.items) || "_No selectable text found on this page._"}`);
      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  const hasText = pages.some((page) => !page.includes("_No selectable text found on this page._"));
  const notice = hasText ? "" : "\n\n> This PDF contains no extractable text. It may be a scanned document; OCR is not included.";
  return normalizeMarkdown(`${pages.join("\n\n")}${notice}`);
}
