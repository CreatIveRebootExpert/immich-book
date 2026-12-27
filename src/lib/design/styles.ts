import type { BookStyle, PrintSettings, RoleStyle } from "../book/schema";
import { DEFAULT_FONT } from "../fonts/catalog";

const role = (font: string, sizePt: number, color: RoleStyle["color"], more: Partial<RoleStyle> = {}): RoleStyle => ({
  font, bold: false, italic: false, sizePt, color, lineHeight: 1.3, letterSpacing: 0, hyphenate: false, paragraphSpacing: 0, ...more,
});
const body = (font: string, sizePt: number) => role(font, sizePt, "ink", { lineHeight: 1.4, hyphenate: true, paragraphSpacing: 0.5 });
const overline = (font: string) => role(font, 10, "accent", { letterSpacing: 0.22 });

/**
 * Buchstile: Farben, Leitmotiv und die Schrift jeder Textrolle. Größen gelten für 21 cm Seitenbreite.
 * Der erste ist die Vorgabe und entspricht dem, was Bücher ohne gewählten Stil schon immer zeigen.
 */
export const STYLES: { name: string; value: BookStyle }[] = [
  { name: "Schlicht", value: {
    id: "schlicht", ornament: "divider", colors: { paper: "#ffffff", ink: "#000000", title: "#000000", accent: "#6b6b6b", ornament: "#c9c9c9" },
    roles: { overline: overline(DEFAULT_FONT), title: role(DEFAULT_FONT, 38, "title", { lineHeight: 1.15 }), subtitle: role(DEFAULT_FONT, 16, "accent"), body: body(DEFAULT_FONT, 11), caption: role(DEFAULT_FONT, 10, "ink") },
  } },
  { name: "Inselzeit", value: {
    id: "inselzeit", ornament: "palm", colors: { paper: "#f5eee2", ink: "#43423f", title: "#2c5a6b", accent: "#a98a48", ornament: "#c3cdb9" },
    roles: { overline: overline("Josefin Sans"), title: role("Great Vibes", 60, "title", { lineHeight: 1.1 }), subtitle: role("Cormorant Garamond", 20, "ink", { italic: true }), body: body("Cormorant Garamond", 13), caption: role("Dancing Script", 15, "title", { lineHeight: 1.1 }) },
  } },
  { name: "Kirschblüte", value: {
    id: "kirschbluete", ornament: "blossom-branch", colors: { paper: "#fbf5f1", ink: "#3d3536", title: "#8c3a46", accent: "#b0776f", ornament: "#e8c3bf" },
    roles: { overline: overline("Josefin Sans"), title: role("Cormorant Garamond", 46, "title", { lineHeight: 1.05 }), subtitle: role("Cormorant Garamond", 19, "ink", { italic: true }), body: body("Cormorant Garamond", 13), caption: role("Dancing Script", 15, "title", { lineHeight: 1.1 }) },
  } },
  { name: "Waldpfad", value: {
    id: "waldpfad", ornament: "fern", colors: { paper: "#f3f1e7", ink: "#33382f", title: "#3f5640", accent: "#94723f", ornament: "#bccab0" },
    roles: { overline: overline("Josefin Sans"), title: role("Playfair Display", 38, "title", { lineHeight: 1.1 }), subtitle: role("Playfair Display", 15, "accent", { italic: true }), body: body("Lora", 11), caption: role("Caveat", 16, "ink", { lineHeight: 1.1 }) },
  } },
  { name: "Küste", value: {
    id: "kueste", ornament: "waves", colors: { paper: "#f2f6f6", ink: "#2e3b42", title: "#23506a", accent: "#c07a55", ornament: "#b4d0d6" },
    roles: { overline: overline("Josefin Sans"), title: role("Josefin Sans", 40, "title", { lineHeight: 1.1, letterSpacing: 0.04 }), subtitle: role("Lora", 15, "accent", { italic: true }), body: body("Lora", 11), caption: role("Caveat", 16, "title", { lineHeight: 1.1 }) },
  } },
  { name: "Abendrot", value: {
    id: "abendrot", ornament: "sun", colors: { paper: "#262a3b", ink: "#ece4d8", title: "#f2c9a1", accent: "#d99a74", ornament: "#454b66" },
    roles: { overline: overline("Josefin Sans"), title: role("Great Vibes", 58, "title", { lineHeight: 1.1 }), subtitle: role("Cormorant Garamond", 20, "ink", { italic: true }), body: body("Cormorant Garamond", 13), caption: role("Dancing Script", 15, "title", { lineHeight: 1.1 }) },
  } },
];
/** Der Stil mit Schriftgrößen für dieses Buchformat */
export function sizedStyle(style: BookStyle, print: Pick<PrintSettings, "width" | "height">): BookStyle {
  const k = Math.min(print.width, print.height) / 210;
  return { ...structuredClone(style), roles: Object.fromEntries(Object.entries(style.roles).map(([r, v]) => [r, { ...v, sizePt: Math.min(400, Math.max(r === "body" || r === "overline" || r === "caption" ? 8 : 4, Math.round(v.sizePt * k * 2) / 2)) }])) as BookStyle["roles"] };
}
export const styleById = (id: string) => STYLES.find((s) => s.value.id === id);
