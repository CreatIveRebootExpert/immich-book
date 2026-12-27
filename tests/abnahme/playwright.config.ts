import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".", timeout: 180_000, workers: 1, reporter: [["list"]], outputDir: "../../test-results/abnahme",
  use: { baseURL: "http://localhost:3102", viewport: { width: 1600, height: 1000 }, locale: "de-DE", actionTimeout: 15_000, trace: "retain-on-failure" },
  webServer: [
    { command: "npx tsx ../mock-immich.ts", port: 3196, env: { MOCK_PORT: "3196" } },
    { command: "npx tsx ../mock-claude.ts", port: 3195, env: { MOCK_CLAUDE_PORT: "3195" } },
  ],
});
