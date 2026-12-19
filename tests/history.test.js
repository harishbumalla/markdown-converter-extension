import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("history retention", () => {
  it("keeps the newest entries when the history limit is exceeded", async () => {
    const now = Date.now();
    const entries = Object.fromEntries(Array.from({ length: 503 }, (_, index) => {
      const id = String(index);
      return [`history:${id}`, { id, timestamp: now - index * 1000 }];
    }));
    const remove = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("indexedDB", { open: () => ({}) });
    vi.stubGlobal("chrome", { storage: { local: {
      get: vi.fn().mockResolvedValue(entries),
      remove
    } } });
    const { pruneHistory } = await import("../src/js/utils/storage.js");

    await pruneHistory(90);

    expect(remove).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith(["history:500", "history:501", "history:502"]);
  });
});
