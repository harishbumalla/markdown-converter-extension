import { describe, expect, it } from "vitest";
import { fileIdentity, filesFromPaste, getExtension, isSupportedFile } from "../src/js/utils/files.js";

describe("file importing helpers", () => {
  it("extracts real file objects from clipboard files and file items without duplicates", () => {
    const pdf = { name: "notes.pdf", size: 12, lastModified: 1 };
    const docx = { name: "report.docx", size: 20, lastModified: 2 };
    const event = {
      clipboardData: {
        files: [pdf],
        items: [
          { kind: "string", getAsFile: () => null },
          { kind: "file", getAsFile: () => pdf },
          { kind: "file", getAsFile: () => docx }
        ]
      }
    };

    expect(filesFromPaste(event)).toEqual([pdf, docx]);
  });

  it("returns no files for text-only or empty clipboard events", () => {
    expect(filesFromPaste({ clipboardData: { files: [], items: [{ kind: "string" }] } })).toEqual([]);
    expect(filesFromPaste({})).toEqual([]);
  });

  it("recognizes supported extensions case-insensitively and rejects path-only entries", () => {
    expect(getExtension("C:\\Documents\\REPORT.PDF")).toBe(".pdf");
    expect(isSupportedFile({ name: "REPORT.PDF" })).toBe(true);
    expect(isSupportedFile({ name: "report.txt" })).toBe(false);
  });

  it("uses filename, size, modification time, and MIME type for duplicate identity", () => {
    const original = { name: "same.pdf", size: 12, lastModified: 50, type: "application/pdf" };
    expect(fileIdentity(original)).toBe(fileIdentity({ ...original }));
    expect(fileIdentity(original)).not.toBe(fileIdentity({ ...original, size: 13 }));
  });
});
