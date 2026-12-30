import { z } from "zod";
import { FRAMES } from "../design/frames";
import { STYLES } from "../design/styles";
import type { Gps } from "../immich/types";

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

/** Ob ein Element auf der Nachbarseite weiterläuft und dort hinter oder vor deren Inhalt liegt */
export const ACROSS = ["no", "below", "above"] as const;
const base = { id, x: mm, y: mm, w: size, h: size, rotation: z.number().min(-360).max(360).default(0), opacity: unit.default(1), across: z.enum(ACROSS).default("no") };
const sizePt = z.number().min(4, "Schrift unter 4 pt ist nicht druckbar.").max(400);
const font = z.string().min(1).max(80);

/** Sofortbild: Papierrand an drei Seiten und ein breiterer Streifen unten, beides innerhalb des Rahmens */
export const polaroidSchema = z.object({ side: z.number().min(0).max(50), bottom: z.number().min(0).max(100), color });
/** Schmuckrahmen innerhalb des Elements: `width` ist die Grundbreite, die Ränder je Art stehen in `FRAME_KINDS` */
export const frameSchema = z.object({ kind: z.enum(FRAMES), width: z.number().min(0.2).max(50), color, paper: color });
export type Frame = z.infer<typeof frameSchema>;
export const captionSchema = z.object({ text: z.string().max(300), font, sizePt, color });

export const photoSchema = z.object({
  ...base,
  type: z.literal("photo"),
  assetId: z.uuid().nullable(),
  crop: cropSchema,
  effects: effectsSchema,
  radius: z.number().min(0).max(500).default(0),
  border: z.object({ width: z.number().min(0).max(50), color }).default({ width: 0, color: "#ffffff" }),
  polaroid: polaroidSchema.nullable().default(null),
  /** Schmuckrahmen statt Sofortbild; Ecken und Rand gelten dann nicht */
  frame: frameSchema.nullable().default(null),
  /** Steht im unteren Papierstreifen und dreht sich mit; ohne Sofortbild unsichtbar */
  caption: captionSchema.nullable().default(null),
  shadow: unit.default(0),
});
export const TEXT_ROLES = ["overline", "title", "subtitle", "body", "caption"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];
export const textSchema = z.object({
  ...base,
  type: z.literal("text"),
  text: z.string().max(5000),
  font,
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  sizePt,
  color,
  align: z.enum(["left", "center", "right"]).default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("top"),
  lineHeight: z.number().min(0.7).max(4).default(1.3),
  letterSpacing: z.number().min(-0.2).max(2).default(0),
  /** Rolle im Buchstil: Wechselt der Stil, wechseln Schrift, Größe und Farbe mit */
  role: z.enum(TEXT_ROLES).nullable().default(null),
  hyphenate: z.boolean().default(false),
  /** Zusätzlicher Abstand zwischen Absätzen in Zeilenhöhen */
  paragraphSpacing: z.number().min(0).max(5).default(0),
});
export const SHAPES = ["rect", "ellipse", "line"] as const;
export const shapeSchema = z.object({
  ...base,
  type: z.literal("shape"),
  shape: z.enum(SHAPES),
  fill: color.nullable().default(null),
  stroke: color,
  strokeWidth: z.number().min(0).max(50).default(0.3),
  dashed: z.boolean().default(false),
  radius: z.number().min(0).max(500).default(0),
  /** Nur beim Rechteck: Schmuckrahmen statt Strich; was darunter liegt, bleibt in der Öffnung sichtbar */
  frame: frameSchema.nullable().default(null),
});

const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;
/** Eingelesene eigene Grafik: nur Pfaddaten, daher weder Skripte noch fremde Adressen möglich */
export const artSchema = z.object({
  name: z.string().max(80), w: z.number().positive().max(1e6), h: z.number().positive().max(1e6),
  parts: z.array(z.object({ d: z.string().max(100_000).regex(PATH), m: z.array(z.number().finite()).length(6).optional(), evenodd: z.boolean().optional(), stroke: z.number().positive().max(1e6).optional() })).min(1).max(400),
}).refine((a) => a.parts.reduce((s, p) => s + p.d.length, 0) <= 150_000, "Die Grafik ist zu umfangreich. Bitte vereinfachen.");
export const ornamentSchema = z.object({
  ...base,
  type: z.literal("ornament"),
  /** Kennung aus dem Katalog, bei eigenen Grafiken „own“ */
  ornament: z.string().min(1).max(40),
  art: artSchema.nullable().default(null),
  color,
  flip: z.boolean().default(false),
});
export const elementSchema = z.discriminatedUnion("type", [photoSchema, textSchema, shapeSchema, ornamentSchema]);
export type PhotoElement = z.infer<typeof photoSchema>;
export type TextElement = z.infer<typeof textSchema>;
export type ShapeElement = z.infer<typeof shapeSchema>;
export type OrnamentElement = z.infer<typeof ornamentSchema>;
export type Element = z.infer<typeof elementSchema>;

/** Vorgabewerte für neu angelegte Elemente, dieselben wie beim Lesen älterer Bücher */
export const PHOTO_DEFAULTS = { rotation: 0, opacity: 1, across: "no", radius: 0, border: { width: 0, color: "#ffffff" }, polaroid: null, frame: null, caption: null, shadow: 0 } as const satisfies Partial<PhotoElement>;
export const TEXT_DEFAULTS = { rotation: 0, opacity: 1, across: "no", bold: false, italic: false, align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0, role: null, hyphenate: false, paragraphSpacing: 0 } as const satisfies Partial<TextElement>;
export const POLAROID = { side: 3, bottom: 14, color: "#ffffff" };

export const PALETTE = ["paper", "ink", "title", "accent", "ornament"] as const;
const roleSchema = z.object({ font, bold: z.boolean(), italic: z.boolean(), sizePt, color: z.enum(PALETTE), lineHeight: z.number().min(0.7).max(4), letterSpacing: z.number().min(-0.2).max(2), hyphenate: z.boolean(), paragraphSpacing: z.number().min(0).max(5) });
export type RoleStyle = z.infer<typeof roleSchema>;
export const styleSchema = z.object({
  id: z.string().max(40), ornament: z.string().min(1).max(40),
  colors: z.object({ paper: color, ink: color, title: color, accent: color, ornament: color }),
  roles: z.object({ overline: roleSchema, title: roleSchema, subtitle: roleSchema, body: roleSchema, caption: roleSchema }),
});
export type BookStyle = z.infer<typeof styleSchema>;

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

/** Umschlag als eigener Bogen: Rückseite, Buchrücken und Titelseite. Maße je Deckel, `spine` ist die Bundstärke. */
export const coverSchema = z.object({
  width: z.number().min(50, "Der Umschlag muss mindestens 50 mm breit sein.").max(1000), height: z.number().min(50, "Der Umschlag muss mindestens 50 mm hoch sein.").max(1000),
  bleed: z.number().min(0).max(40, "Mehr als 40 mm Beschnitt sind am Umschlag nicht vorgesehen."), safe: z.number().min(0).max(50), gutter: z.number().min(0).max(50),
  spine: z.number().min(0, "Der Buchrücken darf nicht negativ sein.").max(100, "Mehr als 100 mm Buchrücken sind nicht vorgesehen."),
  spineText: z.string().max(120).default(""), spineColor: color.nullable().default(null),
});
export type Cover = z.infer<typeof coverSchema>;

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
    cover: coverSchema.nullable().default(null),
  })
  .superRefine((p, ctx) => {
    const short = Math.min(p.width, p.height);
    if (2 * p.safe + 20 > short) ctx.addIssue({ code: "custom", path: ["safe"], message: "Der Sicherheitsabstand lässt auf der Seite weniger als 20 mm Platz." });
    if (p.safe + Math.max(p.safe, p.gutter) + 20 > p.width) ctx.addIssue({ code: "custom", path: ["gutter"], message: "Falzzone und Sicherheitsabstand lassen weniger als 20 mm Breite übrig." });
    const c = p.cover;
    if (c && (2 * c.safe + 20 > c.height || c.safe + Math.max(c.safe, c.gutter) + 20 > c.width)) ctx.addIssue({ code: "custom", path: ["cover"], message: "Die Abstände lassen auf dem Umschlag weniger als 20 mm Platz." });
    if (p.minDpi > p.targetDpi) ctx.addIssue({ code: "custom", path: ["minDpi"], message: "Die Warnschwelle darf nicht über der Zielauflösung liegen." });
  });
export type PrintSettings = z.infer<typeof printSchema>;

export const faceSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), name: z.string().nullable(), /** Kennung der Person in Immich */ person: z.string().optional() });
/** Momentaufnahme der Immich-Metadaten, damit Layout und Prüfung ohne Serverabfrage auskommen */
export const assetSchema = z.object({
  id: z.uuid(), name: z.string(), mime: z.string(), width: z.number().positive(), height: z.number().positive(), takenAt: z.string(),
  place: z.string().nullable(), description: z.string().nullable(), favorite: z.boolean(), rating: z.number().nullable(),
  people: z.array(z.string()), tags: z.array(z.string()), duplicateId: z.string().nullable(), camera: z.string().nullable(),
  faces: z.array(faceSchema).optional(),
  /** Gesperrte Personen auf dem Foto, siehe blocked.ts */
  avoid: z.object({ faces: z.array(faceSchema), keep: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullable() }).optional(),
  /** Serie ähnlicher Aufnahmen, siehe series.ts */
  series: z.object({ id: z.string(), keep: z.boolean(), auto: z.boolean() }).optional(),
});
/** `gps` ist flüchtig: Es fehlt im Schema, und `composeBook` entfernt es. */
export type Asset = z.infer<typeof assetSchema> & { gps?: Gps };

export const bookSchema = z.object({
  version: z.literal(1),
  print: printSchema,
  pages: z.array(pageSchema).min(2, "Ein Buch braucht mindestens 2 Seiten.").max(302, "Mehr als 300 Seiten sind nicht vorgesehen."),
  assets: z.record(z.string(), assetSchema),
  style: styleSchema.default(() => structuredClone(STYLES[0].value)),
});
export type Book = z.infer<typeof bookSchema>;
