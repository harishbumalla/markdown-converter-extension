import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { rowsToMarkdownTable } from "./markdown.js";

export function createTurndownService(options) {
  const turndown = new TurndownService(options);
  turndown.use(gfm);
  turndown.addRule("table", {
    filter: "table",
    replacement(_content, table) {
      const rows = Array.from(table.children).flatMap((section) => {
        if (section.localName === "tr") return [section];
        return Array.from(section.children).filter((child) => child.localName === "tr");
      }).map((row) =>
        Array.from(row.children)
          .filter((cell) => cell.localName === "td" || cell.localName === "th")
          .map((cell) => turndown.turndown(cell.innerHTML))
      );
      return rows.length ? `\n\n${rowsToMarkdownTable(rows)}\n\n` : "";
    }
  });
  return turndown;
}
