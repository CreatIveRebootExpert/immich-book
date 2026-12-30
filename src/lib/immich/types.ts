/** Verschlankte Immich-Daten, wie sie Browser, Layout und KI sehen. */
export type Face = { x: number; y: number; w: number; h: number; name: string | null; person?: string };
/** Aufnahmeort und echte UTC-Zeit. Nur für den Buch-Assistenten, gehört nie ins gespeicherte Buch. */
export type Gps = { lat: number; lon: number; utc: string };
/** Ort aus der Ortssuche von Immich */
export type PlaceHit = { name: string; region: string; lat: number; lon: number };
export type Photo = {
  id: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  takenAt: string;
  place: string | null;
  description: string | null;
  favorite: boolean;
  rating: number | null;
  people: string[];
  tags: string[];
  duplicateId: string | null;
  camera: string | null;
  gps?: Gps;
};
export type OcrLine = { text: string; score: number; points: [number, number][] };
export type PhotoDetails = Photo & { faces: Face[]; ocr: OcrLine[]; exif: Record<string, string> };
export type Album = { id: string; name: string; description: string; count: number; coverId: string | null; start: string | null; end: string | null; shared: boolean };
export type Features = { smartSearch: boolean; faces: boolean; ocr: boolean; version: string };
