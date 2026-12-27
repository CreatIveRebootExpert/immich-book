import "server-only";
import path from "node:path";

/** Zugriff auf die Umgebung erst zur Laufzeit, damit der Build ohne .env gelingt. */
export const env = {
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3100").replace(/\/+$/, "");
  },
  get dataDir() {
    return path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "./data");
  },
  get immichUrl() {
    return (process.env.IMMICH_URL || "").replace(/\/+$/, "").replace(/\/api$/, "");
  },
  get encryptionKey() {
    const key = Buffer.from(process.env.ENCRYPTION_KEY || "", "base64");
    if (key.length !== 32) throw new Error("ENCRYPTION_KEY muss 32 Byte in Base64 enthalten (openssl rand -base64 32).");
    return key;
  },
  get anthropicKey() {
    return process.env.ANTHROPIC_API_KEY || "";
  },
};
