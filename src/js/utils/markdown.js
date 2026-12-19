export function escapeTableCell(value) {
  return String(value ?? "")
    .replace(/\r\n?|\n/g, "<br>")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .trim();
}

export function rowsToMarkdownTable(rows) {
  const normalized = rows.map((row) => row.map(escapeTableCell));
  const columns = normalized.reduce((maximum, row) => Math.max(maximum, row.length), 0);
  if (columns === 0) return "";

  const padded = normalized.map((row) => [...row, ...Array(columns - row.length).fill("")]);
  const header = padded[0];
  const body = padded.slice(1);
  return [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...body.map((row) => `| ${row.join(" | ")} |`)
  ].join("\n");
}

export function normalizeMarkdown(markdown) {
  return `${String(markdown).replace(/\r\n?/g, "\n").trim()}\n`;
}

export function parseXml(xmlText, label) {
  const document = new DOMParser().parseFromString(xmlText, "application/xml");
  if (document.getElementsByTagName("parsererror").length) {
    throw new Error(`${label} contains invalid XML.`);
  }
  return document;
}
