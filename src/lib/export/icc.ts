/** Liest Farbraum, Klasse und Namen aus dem ICC-Kopf; null bei ungültiger Datei. */
export function parseIcc(data: Buffer): { colorSpace: string; deviceClass: string; name: string } | null {
  if (data.length < 132 || data.toString("latin1", 36, 40) !== "acsp" || data.readUInt32BE(0) > data.length) return null;
  const colorSpace = data.toString("latin1", 16, 20).trim();
  const deviceClass = data.toString("latin1", 12, 16).trim();
  let name = "";
  const count = Math.min(200, data.readUInt32BE(128));
  for (let i = 0; i < count && 144 + i * 12 <= data.length; i++) {
    const at = 132 + i * 12;
    if (data.toString("latin1", at, at + 4) !== "desc") continue;
    const tag = data.subarray(data.readUInt32BE(at + 4), data.readUInt32BE(at + 4) + data.readUInt32BE(at + 8));
    if (tag.length < 28) break;
    if (tag.toString("latin1", 0, 4) === "desc") name = tag.toString("latin1", 12, 12 + Math.max(0, tag.readUInt32BE(8) - 1));
    else if (tag.toString("latin1", 0, 4) === "mluc") {
      const raw = Buffer.from(tag.subarray(tag.readUInt32BE(24), tag.readUInt32BE(24) + (tag.readUInt32BE(20) & ~1)));
      name = raw.swap16().toString("utf16le");
    }
    break;
  }
  return { colorSpace, deviceClass, name: name.replace(/[^\p{L}\p{N} .,()%_+-]/gu, "").trim().slice(0, 100) || "Unbenanntes Profil" };
}
