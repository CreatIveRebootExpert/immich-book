import path from "node:path";
import { defineConfig } from "@playwright/test";

const dir = path.resolve("data/e2e");
const env = { DATA_DIR: dir, DATABASE_URL: `file:${dir}/e2e.db`, IMMICH_URL: "http://127.0.0.1:3198", ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), APP_URL: "http://localhost:3101", ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: "http://127.0.0.1:3197", PORT: "3101", HOSTNAME: "127.0.0.1" };
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 3,
  fullyParallel: true,
  // Das erste Konto muss vor allem anderen entstehen; die Leistungsmessung läuft zuletzt und allein.
  projects: [
    { name: "konten", testMatch: /1-.*spec/, fullyParallel: false },
    { name: "ablaeufe", testMatch: /[235]-.*spec/, dependencies: ["konten"] },
    { name: "leistung", testMatch: /4-.*spec/, dependencies: ["ablaeufe"] },
  ],
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3101", viewport: { width: 1600, height: 1000 }, locale: "de-DE", actionTimeout: 10_000, trace: "retain-on-failure" },
  webServer: [
    { command: "tsx tests/mock-immich.ts", port: 3198, env: { MOCK_PORT: "3198" } },
    { command: "tsx tests/mock-claude.ts", port: 3197 },
    { command: "sh tests/e2e/server.sh", port: 3101, env, timeout: 180_000, stdout: "pipe" },
  ],
});
