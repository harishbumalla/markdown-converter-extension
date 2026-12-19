import { describe, expect, it } from "vitest";
import { rowsToMarkdownTable } from "../src/js/utils/markdown.js";

describe("Markdown tables", () => {
  it("handles more rows than the JavaScript argument limit", () => {
    const rows = Array.from({ length: 150_000 }, () => ["value"]);
    rows.push(["last", "extra"]);
    const markdown = rowsToMarkdownTable(rows);
    expect(markdown.startsWith("| value |  |\n| --- | --- |")).toBe(true);
    expect(markdown.endsWith("| last | extra |")).toBe(true);
  });
});
