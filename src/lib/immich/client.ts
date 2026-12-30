import "server-only";
import { HttpError } from "../api";
import { env } from "../env";
import type { Album, Face, Features, Gps, OcrLine, Photo, PhotoDetails, PlaceHit } from "./types";

export const REQUIRED_PERMISSIONS = [
  "user.read", "album.read", "asset.read", "asset.view", "asset.download", "face.read", "person.read",
] as const;

type Raw = {
  id: string; type: string; originalFileName: string; originalMimeType?: string;
  width: number | null; height: number | null; localDateTime: string; fileCreatedAt?: string; isFavorite: boolean; isEdited?: boolean;
  duplicateId?: string | null; people?: { name: string | null; isHidden: boolean }[]; tags?: { value?: string; name: string }[];
  exifInfo?: {
    exifImageWidth?: number | null; exifImageHeight?: number | null; orientation?: string | null; city?: string | null;
    state?: string | null; country?: string | null; description?: string | null; rating?: number | null; make?: string | null;
    model?: string | null; lensModel?: string | null; fNumber?: number | null; exposureTime?: string | null; iso?: number | null; focalLength?: number | null;
    latitude?: number | null; longitude?: number | null;
  };
};
export type Login = { token: string; id: string; name: string; admin: boolean };
type SearchPage = { assets: { items: Raw[]; nextPage: string | null; nextCursor?: string | null } };

export function toPhoto(a: Raw): Photo {
  const e = a.exifInfo ?? {};
  let width = a.width ?? 0;
  let height = a.height ?? 0;
  if (!width || !height) {
    // EXIF-Maße beschreiben den Sensor; ab Orientierung 5 ist das Bild hochkant.
    const turned = Number(e.orientation) >= 5;
    width = (turned ? e.exifImageHeight : e.exifImageWidth) || 3;
    height = (turned ? e.exifImageWidth : e.exifImageHeight) || 2;
  }
  return {
    id: a.id, name: a.originalFileName, mime: a.originalMimeType ?? "image/jpeg", width, height, takenAt: a.localDateTime,
    place: [e.city, e.country].filter(Boolean).join(", ") || null,
    description: e.description || null, favorite: a.isFavorite, rating: e.rating ?? null,
    people: (a.people ?? []).filter((p) => p.name && !p.isHidden).map((p) => p.name!),
    tags: (a.tags ?? []).map((t) => t.value ?? t.name),
    duplicateId: a.duplicateId ?? null,
    camera: [e.make, e.model].filter(Boolean).join(" ") || null,
  };
}

/** 0/0 schreiben manche Kameras ohne Empfang, das ist kein Aufnahmeort. */
export function toGps(a: Raw): Gps | undefined {
  const { latitude: lat, longitude: lon } = a.exifInfo ?? {};
  if (typeof lat !== "number" || typeof lon !== "number" || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return undefined;
  return { lat, lon, utc: a.fileCreatedAt ?? a.localDateTime };
}

type RawFace = { boundingBoxX1: number; boundingBoxX2: number; boundingBoxY1: number; boundingBoxY2: number; imageWidth: number; imageHeight: number; person: { id?: string; name: string | null } | null };
/** Immich misst Gesichter in Pixeln der analysierten Ansicht; wir speichern Anteile von 0 bis 1. */
export const toFace = (f: RawFace): Face => ({
  x: f.boundingBoxX1 / f.imageWidth, y: f.boundingBoxY1 / f.imageHeight,
  w: (f.boundingBoxX2 - f.boundingBoxX1) / f.imageWidth, h: (f.boundingBoxY2 - f.boundingBoxY1) / f.imageHeight,
  name: f.person?.name || null,
  ...(f.person?.id ? { person: f.person.id } : {}),
});

export class ImmichClient {
  /** `auth` ist ein API-Key, bei der Anmeldung kurz eine Immich-Sitzung oder noch nichts. */
  constructor(private auth: string | { session: string } | null, private base = env.immichUrl, private fetcher: typeof fetch = fetch) {}

  async raw(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.base) throw new HttpError(503, "IMMICH_URL ist auf dem Server nicht gesetzt.", "immich_unconfigured");
    let res: Response;
    try {
      res = await this.fetcher(`${this.base}/api${path}`, {
        ...init,
        headers: { ...init.headers, ...(typeof this.auth === "string" ? { "x-api-key": this.auth } : this.auth ? { authorization: `Bearer ${this.auth.session}` } : {}) },
        signal: init.signal ?? AbortSignal.timeout(60_000),
      });
    } catch {
      throw new HttpError(502, "Der Immich-Server ist nicht erreichbar.", "immich_unreachable");
    }
    if (res.ok) return res;
    const body = (await res.json().catch(() => ({}))) as { message?: unknown };
    const detail = String(body.message ?? "");
    if (res.status === 401) throw new HttpError(422, "Immich lehnt den API-Key ab. Bitte neu anmelden.", "immich_key_invalid");
    if (res.status === 403) {
      const missing = /permission:?\s*([\w.]+)/i.exec(detail)?.[1];
      throw new HttpError(422, missing ? `Dem Immich-API-Key fehlt das Recht „${missing}“.` : "Der Immich-API-Key hat dafür keine Rechte.", "immich_permission");
    }
    if (res.status === 404 || (res.status === 400 && /not found|no .*access/i.test(detail)))
      throw new HttpError(404, "In Immich nicht gefunden oder kein Zugriff.", "immich_not_found");
    throw new HttpError(502, `Immich antwortet mit Fehler ${res.status}.`, "immich_error");
  }

  private async json<T>(path: string, body?: unknown): Promise<T> {
    const res = await this.raw(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as T;
  }

  private async checkVersion() {
    const v = await this.json<{ major: number; minor: number }>("/server/version");
    if (v.major < 3 || (v.major === 3 && v.minor < 2)) throw new HttpError(422, `Immich ${v.major}.${v.minor} ist zu alt, benötigt wird mindestens 3.2.`, "immich_version");
  }

  /** Beginnt die Anmeldung und nennt die Adresse des Anbieters, den Immich nutzt. */
  async startLogin(redirectUri: string, state: string, codeChallenge: string): Promise<string> {
    await this.checkVersion();
    if (!(await this.json<{ oauth: boolean }>("/server/features")).oauth) throw new HttpError(503, "In Immich ist die Anmeldung über OAuth nicht eingeschaltet.", "immich_oauth_off");
    const { url } = await this.json<{ url: string }>("/oauth/authorize", { redirectUri, state, codeChallenge }).catch((e: unknown) => {
      if (e instanceof HttpError && e.code === "immich_error") throw new HttpError(502, "Immich kann die Anmeldung nicht starten. Vermutlich erreicht der Immich-Server den Anmeldedienst nicht.", "immich_oauth_failed");
      throw e;
    });
    if (!/^https?:$/.test(new URL(url).protocol)) throw new HttpError(502, "Immich nennt eine ungültige Anmeldeadresse.", "immich_oauth_failed");
    return url;
  }

  /** Lässt Immich die Rückkehr vom Anbieter prüfen. `url` ist die vollständige Rücksprungadresse samt Code. */
  async finishLogin(url: string, state: string, codeVerifier: string): Promise<Login> {
    const r = await this.json<{ accessToken: string; userId: string; name: string | null; userEmail: string; isAdmin: boolean }>("/oauth/callback", { url, state, codeVerifier });
    if (!r.accessToken || !r.userId) throw new HttpError(502, "Immich hat die Anmeldung nicht bestätigt.", "immich_error");
    return { token: r.accessToken, id: r.userId, name: r.name || r.userEmail, admin: r.isAdmin === true };
  }

  /** Legt mit der Immich-Sitzung den API-Key an, nur mit den nötigen Leserechten. */
  async createKey(): Promise<string> {
    return (await this.json<{ secret: string }>("/api-keys", { name: "Fotobuch", permissions: REQUIRED_PERMISSIONS })).secret;
  }

  async logout(): Promise<void> {
    await this.raw("/auth/logout", { method: "POST" });
  }

  async me(): Promise<{ id: string; name: string | null }> {
    return this.json("/users/me");
  }

  /** Prüft Version, Key und Rechte und nennt den Besitzer des Keys. */
  async verify(): Promise<{ id: string }> {
    await this.checkVersion();
    const { permissions } = await this.json<{ permissions: string[] }>("/api-keys/me");
    const missing = permissions.includes("all") ? [] : REQUIRED_PERMISSIONS.filter((p) => !permissions.includes(p));
    if (missing.length) throw new HttpError(422, `Dem API-Key fehlen Rechte: ${missing.join(", ")}.`, "immich_permission");
    return { id: (await this.me()).id };
  }

  async features(): Promise<Features> {
    const [f, v] = await Promise.all([
      this.json<{ smartSearch: boolean; facialRecognition: boolean; ocr?: boolean }>("/server/features"),
      this.json<{ major: number; minor: number; patch: number }>("/server/version"),
    ]);
    return { smartSearch: f.smartSearch, faces: f.facialRecognition, ocr: !!f.ocr, version: `${v.major}.${v.minor}.${v.patch}` };
  }

  async albums(): Promise<Album[]> {
    const list = await this.json<{ id: string; albumName: string; description: string; assetCount: number; albumThumbnailAssetId: string | null; startDate?: string; endDate?: string; shared: boolean }[]>("/albums");
    return list
      .map((a) => ({ id: a.id, name: a.albumName, description: a.description, count: a.assetCount, coverId: a.albumThumbnailAssetId, start: a.startDate ?? null, end: a.endDate ?? null, shared: a.shared }))
      .sort((a, b) => (b.end ?? "").localeCompare(a.end ?? ""));
  }

  /** Alle Fotos eines Albums in zeitlicher Folge. Videos werden gezählt, aber ausgelassen. Koordinaten nur auf Wunsch, siehe `Gps`. */
  async albumPhotos(albumId: string, withGps = false): Promise<{ photos: Photo[]; skipped: number }> {
    const found = new Map<string, Raw>();
    let cursor: string | null | undefined;
    do {
      const page: SearchPage = await this.json("/search/metadata", {
        filter: { albumIds: { any: [albumId] } }, size: 500, withExif: true, withPeople: true, ...(cursor ? { cursor } : {}),
      });
      for (const a of page.assets.items) found.set(a.id, a);
      const next: string | null | undefined = page.assets.nextCursor;
      if (next && next === cursor) break;
      cursor = next;
    } while (cursor);
    const all = [...found.values()];
    const photos = all.filter((a) => a.type === "IMAGE").map((a): Photo => { const gps = withGps && toGps(a); return gps ? { ...toPhoto(a), gps } : toPhoto(a); }).sort((a, b) => a.takenAt.localeCompare(b.takenAt) || a.name.localeCompare(b.name));
    return { photos, skipped: all.length - photos.length };
  }

  /** Semantische Suche (CLIP) oder „ähnliche Bilder“, immer auf das Album beschränkt. */
  async smartSearch(albumId: string, q: { query?: string; similarTo?: string }): Promise<Photo[]> {
    const page = await this.json<SearchPage>("/search/smart", {
      ...(q.similarTo ? { queryAssetId: q.similarTo } : { query: q.query }),
      filter: { albumIds: { any: [albumId] }, type: { eq: "IMAGE" } }, size: 60, withExif: true, language: "de",
    }).catch((e: unknown) => {
      // Bei eingeschalteter Suche, aber stehendem ML-Modul meldet Immich nur einen internen Fehler.
      if (!q.similarTo && e instanceof HttpError && e.code === "immich_error") throw new HttpError(502, "Die Motivsuche ist in Immich eingeschaltet, scheitert dort aber. Vermutlich läuft das Machine-Learning-Modul nicht.", "immich_ml");
      throw e;
    });
    return page.assets.items.map(toPhoto);
  }

  /** Ortssuche in der Ortsliste von Immich */
  async searchPlaces(name: string): Promise<PlaceHit[]> {
    const list = await this.json<{ name: string; latitude: number; longitude: number; admin1name?: string; admin2name?: string }[]>(`/search/places?name=${encodeURIComponent(name)}`);
    return list.map((p) => ({ name: p.name, region: p.admin1name ?? p.admin2name ?? "", lat: p.latitude, lon: p.longitude }));
  }

  /** Adresse des Kartenstils, den Immich selbst nutzt; der Browser lädt ihn und die Kacheln direkt beim Anbieter. */
  async mapStyle(): Promise<string | null> {
    const { mapLightStyleUrl: url } = await this.json<{ mapLightStyleUrl?: string }>("/server/config");
    return url && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null;
  }

  /** Namen aller in Immich benannten Personen, auch der ausgeblendeten */
  async peopleNames(): Promise<string[]> {
    const names = new Set<string>();
    for (let page = 1, more = true; more && page <= 100; page++) {
      const r = await this.json<{ people: { name: string | null }[]; hasNextPage?: boolean }>(`/people?withHidden=true&size=1000&page=${page}`);
      for (const p of r.people) if (p.name?.trim()) names.add(p.name.trim());
      more = !!r.hasNextPage;
    }
    return [...names];
  }

  /** Vorschaubild einer Person, also ihr Gesicht */
  async personThumbnail(id: string): Promise<Response> {
    return this.raw(`/people/${encodeURIComponent(id)}/thumbnail`);
  }

  async faces(id: string): Promise<Face[]> {
    return (await this.json<RawFace[]>(`/faces?id=${encodeURIComponent(id)}`)).filter((f) => f.imageWidth > 0 && f.imageHeight > 0).map(toFace);
  }

  async ocr(id: string): Promise<OcrLine[]> {
    const lines = await this.json<Record<string, number & string>[]>(`/assets/${encodeURIComponent(id)}/ocr`);
    return lines.map((l) => ({ text: l.text, score: l.textScore, points: [[l.x1, l.y1], [l.x2, l.y2], [l.x3, l.y3], [l.x4, l.y4]] }));
  }

  async asset(id: string): Promise<Photo & { edited: boolean; exif: Record<string, string> }> {
    const a = await this.json<Raw>(`/assets/${encodeURIComponent(id)}`);
    const e = a.exifInfo ?? {};
    const exif: Record<string, string> = {};
    if (e.lensModel) exif["Objektiv"] = e.lensModel;
    if (e.fNumber) exif["Blende"] = `f/${e.fNumber}`;
    if (e.exposureTime) exif["Belichtung"] = `${e.exposureTime} s`;
    if (e.iso) exif["ISO"] = String(e.iso);
    if (e.focalLength) exif["Brennweite"] = `${e.focalLength} mm`;
    return { ...toPhoto(a), edited: !!a.isEdited, exif };
  }

  async details(id: string): Promise<PhotoDetails> {
    const features = await this.features();
    const [asset, faces, ocr] = await Promise.all([this.asset(id), this.faces(id), features.ocr ? this.ocr(id) : []]);
    return { ...asset, faces, ocr };
  }

  async view(id: string, size: "thumbnail" | "preview" | "fullsize"): Promise<Buffer> {
    const res = await this.raw(`/assets/${encodeURIComponent(id)}/thumbnail?size=${size}&edited=true`, { redirect: "follow" });
    return Buffer.from(await res.arrayBuffer());
  }

  /** Die ersten Bytes des Originals. Beachtet der Server den Bereich nicht, bricht die Übertragung danach ab. */
  async head(id: string, bytes: number): Promise<Buffer> {
    const res = await this.raw(`/assets/${encodeURIComponent(id)}/original`, { headers: { range: `bytes=0-${bytes - 1}` } });
    const reader = res.body?.getReader();
    const parts: Uint8Array[] = [];
    for (let size = 0; reader && size < bytes; ) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.length;
    }
    void reader?.cancel().catch(() => {});
    return Buffer.concat(parts).subarray(0, bytes);
  }

  /** Original, samt der Bearbeitung in Immich */
  async original(id: string): Promise<Buffer> {
    const res = await this.raw(`/assets/${encodeURIComponent(id)}/original?edited=true`, { signal: AbortSignal.timeout(180_000) });
    return Buffer.from(await res.arrayBuffer());
  }

  /** Beste druckbare Fassung. HEIC und RAW liefert Immich als JPEG in voller Größe. */
  async best(id: string): Promise<Buffer> {
    const { mime } = await this.asset(id);
    if (/^image\/(jpeg|png|webp|tiff|avif)$/.test(mime)) {
      return this.original(id);
    }
    return this.view(id, "fullsize").catch(() => this.view(id, "preview"));
  }
}
