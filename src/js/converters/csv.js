import Papa from "papaparse";
import { normalizeMarkdown, rowsToMarkdownTable } from "../utils/markdown.js";

export function convertCsv(text) {
  const source = text.replace(/^\uFEFF/, "");
  if (!source.trim()) throw new Error("The CSV file is empty.");
  const parsed = Papa.parse(source, {
    skipEmptyLines: false,
    dynamicTyping: false
  });
  const firstError = parsed.errors.find((error) => error.type === "Quotes");
  if (firstError) {
    throw new Error(`CSV parsing failed on row ${firstError.row + 1}: ${firstError.message}`);
  }
  const rows = parsed.data;
  // Papa Parse represents a final record separator as an additional empty row.
  if (/(?:\r\n|\r|\n)$/.test(source) && rows.at(-1)?.length === 1 && rows.at(-1)[0] === "") {
    rows.pop();
  }
  if (!rows.length || (rows.length === 1 && rows[0].every((cell) => cell === ""))) {
    throw new Error("The CSV file is empty.");
  }
  return normalizeMarkdown(rowsToMarkdownTable(rows));
}
