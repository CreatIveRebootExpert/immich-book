export type FontInfo = { family: string; slug: string; kind: "Sans" | "Serif" | "Schreibschrift" | "Auszeichnung"; bold: boolean; italic: boolean };
const f = (family: string, kind: FontInfo["kind"], bold = true, italic = true): FontInfo => ({ family, kind, bold, italic, slug: family.toLowerCase().replaceAll(" ", "-") });

/** Mitgelieferte Schriften, alle unter der SIL Open Font License (public/fonts/licenses) */
export const FONTS: FontInfo[] = [
  f("Inter", "Sans"), f("Montserrat", "Sans"), f("Raleway", "Sans"), f("Lato", "Sans"), f("Open Sans", "Sans"), f("Nunito", "Sans"), f("Josefin Sans", "Sans"),
  f("Playfair Display", "Serif"), f("Merriweather", "Serif"), f("Lora", "Serif"), f("EB Garamond", "Serif"), f("Cormorant Garamond", "Serif"), f("Libre Baskerville", "Serif"),
  f("Dancing Script", "Schreibschrift", true, false), f("Great Vibes", "Schreibschrift", false, false), f("Pacifico", "Schreibschrift", false, false), f("Caveat", "Schreibschrift", true, false), f("Sacramento", "Schreibschrift", false, false),
  f("Bebas Neue", "Auszeichnung", false, false), f("Abril Fatface", "Auszeichnung", false, false), f("Amatic SC", "Auszeichnung", true, false),
];
export const DEFAULT_FONT = "Lora";
export type CustomFont = { id: string; family: string; format: string };

const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+FEFF";
const LATIN_EXT = "U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

export type FontFile = { subset: "latin" | "latin-ext" | "all"; path: string; range?: string };
/** Tatsächlich vorhandener Schnitt; fehlende Schnitte fallen auf den normalen zurück. */
export function resolveFace(family: string, bold: boolean, italic: boolean) {
  const info = FONTS.find((x) => x.family === family);
  if (!info) return null;
  return { info, bold: bold && info.bold, italic: italic && info.italic };
}
export function fontFiles(family: string, bold: boolean, italic: boolean): FontFile[] | null {
  const face = resolveFace(family, bold, italic);
  if (!face) return null;
  const tail = `${face.bold ? 700 : 400}-${face.italic ? "italic" : "normal"}.woff2`;
  return [
    { subset: "latin", path: `/fonts/${face.info.slug}-latin-${tail}`, range: LATIN },
    { subset: "latin-ext", path: `/fonts/${face.info.slug}-latin-ext-${tail}`, range: LATIN_EXT },
  ];
}
export const faceKey = (family: string, bold: boolean, italic: boolean) => `${family}|${bold ? 700 : 400}|${italic ? "i" : "n"}`;
