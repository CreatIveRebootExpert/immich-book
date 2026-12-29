import type { Asset, Face } from "./types";

/** Ab so vielen Gesichtern geht eine gesperrte Person in der Gruppe unter, das Foto bleibt. */
export const CROWD = 3;
/** Schmaler darf der Rest eines beschnittenen Fotos nicht werden. */
const MIN_KEEP = 0.3;

/**
 * Senkrechter Streifen neben der gesperrten Person, der die andere ganz zeigt; null, wenn es keinen gibt.
 * Eine Gesichtsbreite Abstand je Seite deckt die Schultern ab.
 */
function beside(blocked: Face, other: Face) {
  const left = { x: 0, w: blocked.x - blocked.w }, right = { x: blocked.x + 2 * blocked.w, w: 1 - blocked.x - 2 * blocked.w };
  const fit = [left, right].find((s) => s.w >= MIN_KEEP && other.x >= s.x && other.x + other.w <= s.x + s.w);
  return fit ? { ...fit, y: 0, h: 1 } : null;
}

/**
 * Vermerkt an jedem Foto mit gesperrter Person, was die Anordnung tun soll: `keep` ist der Bildteil ohne sie,
 * null heißt weglassen. Fotos, Gesichter und Namen bleiben unverändert, der Vermerk lässt sich also jederzeit neu rechnen.
 */
export function avoidBlocked(assets: Asset[], people: string[]): Asset[] {
  const blocked = new Set(people);
  return assets.map((asset) => {
    const { avoid, ...a } = asset;
    const faces = a.faces ?? [];
    const hit = faces.filter((f) => f.person && blocked.has(f.person));
    if (!hit.length || faces.length >= CROWD) return avoid ? a : asset;
    const others = faces.filter((f) => !hit.includes(f));
    return { ...a, avoid: { faces: hit, keep: others.length === 1 ? beside(hit[0], others[0]) : null } };
  });
}

export const leftOut = (a: Asset) => !!a.avoid && !a.avoid.keep;

/** Gesichter, die nach dem Beschnitt noch zu sehen sind */
export function visibleFaces(a: Asset): Face[] {
  const faces = a.faces ?? [];
  return a.avoid?.keep ? faces.filter((f) => !a.avoid!.faces.some((b) => b.x === f.x && b.y === f.y)) : faces;
}

/** Größe des nutzbaren Bildteils in Pixeln, maßgeblich für Format und Auflösung */
export const shownSize = (a: Asset) => ({ width: a.width * (a.avoid?.keep?.w ?? 1), height: a.height * (a.avoid?.keep?.h ?? 1) });
