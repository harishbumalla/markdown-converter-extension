import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/js/converters/index.js", () => ({ convertFile: vi.fn().mockResolvedValue("## Page 1\n\nPDF hello") }));
vi.mock("../src/js/utils/storage.js", () => ({
  deleteBinary: vi.fn(),
  getBinary: vi.fn().mockResolvedValue(new Blob(["PDF source"])),
  putBinary: vi.fn()
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("converted PDF clipboard handling", () => {
  it.each([
    { enabled: true, copySucceeds: true, expected: "Copied to clipboard" },
    { enabled: true, copySucceeds: false, expected: "Clipboard copy failed" },
    { enabled: false, copySucceeds: true, expected: "" }
  ])("continues conversion with clipboard settings $enabled and copy result $copySucceeds", async ({ enabled, copySucceeds, expected }) => {
    let job = { id: "pdf", filename: "sample.pdf", extension: ".pdf", status: "Queued" };
    const execCommand = vi.fn(() => copySucceeds);
    vi.stubGlobal("chrome", { runtime: {
      onMessage: { addListener: vi.fn() },
      sendMessage: vi.fn(async ({ type, job: savedJob }) => {
        if (type === "OFFSCREEN_LIST_JOBS") return { result: [job] };
        if (type === "OFFSCREEN_SAVE_JOB") job = { ...savedJob };
        if (type === "OFFSCREEN_READ_SETTINGS") return { result: { clipboardCopy: enabled, automaticDownloads: false, historyRetentionDays: 90 } };
        if (type === "OFFSCREEN_CREATE_HISTORY") return { result: { id: "history" } };
        return { result: null };
      })
    } });
    const original = Object.getOwnPropertyDescriptor(document, "execCommand");
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await import("../src/js/offscreen.js");
      await vi.waitFor(() => expect(job.status).toBe("Ready to download"));
      expect(job.clipboardStatus).toBe(expected);
      expect(execCommand).toHaveBeenCalledTimes(enabled ? 1 : 0);
      expect(document.querySelector("textarea")).toBeNull();
    } finally {
      if (original) Object.defineProperty(document, "execCommand", original);
      else delete document.execCommand;
    }
  });
});
