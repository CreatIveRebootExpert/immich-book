import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

/** Frische Testdatenbank je Lauf, getrennt von den Entwicklungsdaten. */
export default function setup() {
  rmSync("data/test", { recursive: true, force: true });
  mkdirSync("data/test", { recursive: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:../data/test/test.db" }, stdio: "pipe" });
}
