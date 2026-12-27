import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), "server-only": fileURLToPath(new URL("./tests/empty.ts", import.meta.url)) } },
  test: { include: ["src/**/*.test.{ts,tsx}"], globalSetup: ["tests/db-setup.ts"], env: { ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), DATA_DIR: "./data/test", DATABASE_URL: "file:../data/test/test.db", APP_URL: "http://localhost:3100", IMMICH_URL: "http://immich.test" } },
});
