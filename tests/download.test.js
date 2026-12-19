import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/js/converters/index.js", () => ({ convertFile: vi.fn() }));
vi.mock("../src/js/utils/storage.js", () => ({
  deleteBinary: vi.fn(),
  getBinary: vi.fn().mockResolvedValue(new Blob(["Markdown"])),
  putBinary: vi.fn()
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("pending downloads", () => {
  it("reports a failed download to the popup", async () => {
    const job = { id: "1", status: "Ready to download", outputAvailable: true };
    let listener;
    const sendMessage = vi.fn(async ({ type }) => {
      if (type === "OFFSCREEN_LIST_JOBS") return { result: [{ ...job, error: "Disk full" }] };
      if (type === "OFFSCREEN_READ_SETTINGS") return { result: { historyRetentionDays: 90 } };
      if (type === "OFFSCREEN_DOWNLOAD") return { result: false };
      return { result: null };
    });
    vi.stubGlobal("chrome", { runtime: {
      sendMessage,
      onMessage: { addListener: (callback) => { listener = callback; } }
    } });
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL() { return "blob:example"; }
      static revokeObjectURL() {}
    });
    await import("../src/js/offscreen.js");

    const response = await new Promise((resolve) => {
      listener({ target: "offscreen", type: "DOWNLOAD_OUTPUT", jobId: "1" }, {}, resolve);
    });
    expect(response).toEqual({ error: "Disk full" });
  });
});
