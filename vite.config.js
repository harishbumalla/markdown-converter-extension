import { defineConfig } from "vitest/config";

export default defineConfig({
  publicDir: "public",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome116",
    rollupOptions: {
      input: {
        popup: "index.html",
        offscreen: "offscreen.html",
        background: "src/js/background.js"
      },
      output: {
        entryFileNames: (chunk) => chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]"
      }
    }
  },
  test: {
    include: ["tests/**/*.test.js"],
    environment: "jsdom",
    setupFiles: ["./tests/setup.js"]
  }
});
