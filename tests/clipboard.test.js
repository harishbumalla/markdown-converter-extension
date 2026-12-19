import { describe, expect, it, vi } from "vitest";
import { copyMarkdownToClipboard } from "../src/js/utils/clipboard.js";

describe("offscreen Markdown clipboard", () => {
  function clipboardDocument(execCommand) {
    return { createElement: (tag) => document.createElement(tag), body: document.body, execCommand };
  }

  it("selects the complete Markdown and removes the temporary field after copying", () => {
    const markdown = "## Page 1\n\nPDF hello";
    const execCommand = vi.fn((command) => {
      const buffer = document.querySelector("textarea");
      expect(command).toBe("copy");
      expect(buffer.value).toBe(markdown);
      expect(buffer.selectionStart).toBe(0);
      expect(buffer.selectionEnd).toBe(markdown.length);
      return true;
    });
    copyMarkdownToClipboard(markdown, clipboardDocument(execCommand));
    expect(execCommand).toHaveBeenCalledOnce();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("reports failed copies and cleans up the temporary field", () => {
    expect(() => copyMarkdownToClipboard("text", clipboardDocument(() => false))).toThrow("could not copy");
    expect(document.querySelector("textarea")).toBeNull();
    expect(() => copyMarkdownToClipboard("text", clipboardDocument(() => { throw new Error("unavailable"); }))).toThrow("unavailable");
    expect(document.querySelector("textarea")).toBeNull();
  });
});
