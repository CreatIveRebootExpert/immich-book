import { z } from "zod";

/** Alle Längen in Millimetern, Ursprung ist die linke obere Ecke der beschnittenen Seite. */
const mm = z.number().finite().min(-2000).max(2000);
const size = z.number().finite().min(1, "Elemente müssen mindestens 1 mm groß sein.").max(3000);
const unit = z.number().finite().min(0).max(1);
export const id = z.string().min(1).max(64).regex(/^[\w-]+$/);
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Farben bitte als #rrggbb angeben.");

export const effectsSchema = z.object({
  blur: unit.default(0),
  sharpen: unit.default(0),
  outline: unit.default(0),
  outlineOnly: z.boolean().default(false),
  grayscale: unit.default(0),
  sepia: unit.default(0),
  brightness: z.number().min(-1).max(1).default(0),
  contrast: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(-1).max(1).default(0),
});
export type Effects = z.infer<typeof effectsSchema>;
export const NO_EFFECTS: Effects = effectsSchema.parse({});

/** cx/cy: Mitte des sichtbaren Ausschnitts als Anteil des Bildes, zoom 1 = Rahmen gerade gefüllt */
export const cropSchema = z.object({ cx: unit, cy: unit, zoom: z.number().min(1).max(10) });
export type Crop = z.infer<typeof cropSchema>;

const base = { id, x: mm, y: mm, w: size, h: size, rotation: z.number().min(-360).max(360).default(0), opacity: unit.default(1) };

export const photoSchema = z.object({
  ...base,
  type: z.literal("photo"),
  assetId: z.uuid().nullable(),
  crop: cropSchema,
  effects: effectsSchema,
  radius: z.number().min(0).max(500).default(0),
  border: z.object({ width: z.number().min(0).max(50), color }).default({ width: 0, color: "#ffffff" }),
});
export const textSchema = z.object({
  ...base,
  type: z.literal("text"),
  text: z.string().max(5000),
  font: z.string().min(1).max(80),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  sizePt: z.number().min(4, "Schrift unter 4 pt ist nicht druckbar.").max(400),
  color,
  align: z.enum(["left", "center", "right"]).default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("top"),
  lineHeight: z.number().min(0.7).max(4).default(1.3),
  letterSpacing: z.number().min(-0.2).max(2).default(0),
});
export const elementSchema = z.discriminatedUnion("type", [photoSchema, textSchema]);
export type PhotoElement = z.infer<typeof photoSchema>;
export type TextElement = z.infer<typeof textSchema>;
export type Element = z.infer<typeof elementSchema>;

export const PATTERNS = ["dots", "stripes", "grid", "diagonal", "waves", "confetti", "crosses", "scales", "triangles", "lines"] as const;
export const backgroundSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("color"), color }),
  z.object({ type: z.literal("gradient"), from: color, to: color, angle: z.number().min(0).max(360) }),
  z.object({ type: z.literal("pattern"), pattern: z.enum(PATTERNS), fg: color, bg: color, scale: z.number().min(0.3).max(5) }),
  z.object({ type: z.literal("photo"), assetId: z.uuid(), blur: unit, tint: color, tintOpacity: unit }),
]);
export type Background = z.infer<typeof backgroundSchema>;

export const pageSchema = z.object({ id, background: backgroundSchema, elements: z.array(elementSchema).max(100), locked: z.boolean().default(false) });
export type Page = z.infer<typeof pageSchema>;

export const printSchema = z
  .object({
    width: z.number().min(50, "Die Seite muss mindestens 50 mm breit sein.").max(1000, "Die Seite darf höchstens 1000 mm breit sein."),
    height: z.number().min(50, "Die Seite muss mindestens 50 mm hoch sein.").max(1000, "Die Seite darf höchstens 1000 mm hoch sein."),
    bleed: z.number().min(0, "Der Beschnitt darf nicht negativ sein.").max(20, "Mehr als 20 mm Beschnitt sind nicht vorgesehen."),
    safe: z.number().min(0, "Der Sicherheitsabstand darf nicht negativ sein.").max(50, "Mehr als 50 mm Sicherheitsabstand sind nicht vorgesehen."),
    gutter: z.number().min(0, "Die Falzzone darf nicht negativ sein.").max(50, "Mehr als 50 mm Falzzone sind nicht vorgesehen."),
    minGap: z.number().min(0, "Der Mindestabstand darf nicht negativ sein.").max(50, "Mehr als 50 mm Mindestabstand sind nicht vorgesehen."),
    targetDpi: z.number().int("Die Auflösung muss eine ganze Zahl sein.").min(150, "Die Zielauflösung muss mindestens 150 dpi betragen.").max(600, "Mehr als 600 dpi bringen im Druck nichts."),
    minDpi: z.number().int("Die Auflösung muss eine ganze Zahl sein.").min(72, "Die Warnschwelle muss mindestens 72 dpi betragen.").max(600),
    colorMode: z.enum(["srgb", "cmyk"]),
    iccProfileId: z.string().max(64).nullable(),
    pageMultiple: z.union([z.literal(2), z.literal(4), z.literal(8)]).default(2),
  })
  .superRefine((p, ctx) => {
    const short = Math.min(p.width, p.height);
    if (2 * p.safe + 20 > short) ctx.addIssue({ code: "custom", path: ["safe"], message: "Der Sicherheitsabstand lässt auf der Seite weniger als 20 mm Platz." });
    if (p.safe + Math.max(p.safe, p.gutter) + 20 > p.width) ctx.addIssue({ code: "custom", path: ["gutter"], message: "Falzzone und Sicherheitsabstand lassen weniger als 20 mm Breite übrig." });
    if (p.minDpi > p.targetDpi) ctx.addIssue({ code: "custom", path: ["minDpi"], message: "Die Warnschwelle darf nicht über der Zielauflösung liegen." });
  });
export type PrintSettings = z.infer<typeof printSchema>;

export const faceSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), name: z.string().nullable() });
/** Momentaufnahme der Immich-Metadaten, damit Layout und Prüfung ohne Serverabfrage auskommen */
export const assetSchema = z.object({
  id: z.uuid(), name: z.string(), mime: z.string(), width: z.number().positive(), height: z.number().positive(), takenAt: z.string(),
  place: z.string().nullable(), description: z.string().nullable(), favorite: z.boolean(), rating: z.number().nullable(),
  people: z.array(z.string()), tags: z.array(z.string()), duplicateId: z.string().nullable(), camera: z.string().nullable(),
  faces: z.array(faceSchema).optional(),
});
export type Asset = z.infer<typeof assetSchema>;

export const bookSchema = z.object({
  version: z.literal(1),
  print: printSchema,
  pages: z.array(pageSchema).min(2, "Ein Buch braucht mindestens 2 Seiten.").max(300, "Mehr als 300 Seiten sind nicht vorgesehen."),
  assets: z.record(z.string(), assetSchema),
});
export type Book = z.infer<typeof bookSchema>;
