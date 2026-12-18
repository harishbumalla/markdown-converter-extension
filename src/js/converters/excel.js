import * as XLSX from "@e965/xlsx";
import { normalizeMarkdown, rowsToMarkdownTable } from "../utils/markdown.js";

export function convertExcel(arrayBuffer) {
  const workbook = XLSX.read(arrayBuffer, { type: "array", cellDates: true });
  if (!workbook.SheetNames.length) throw new Error("The workbook does not contain any worksheets.");

  const sections = workbook.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
      header: 1,
      raw: false,
      defval: "",
      blankrows: true
    });
    const table = rowsToMarkdownTable(rows);
    return `## ${name}\n\n${table || "_This worksheet is empty._"}`;
  });
  return normalizeMarkdown(sections.join("\n\n"));
}
