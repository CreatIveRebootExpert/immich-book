import "server-only";
import type { Project } from "@prisma/client";
import { spineColor } from "./book/cover";
import { coverPages, pagePrint } from "./book/geometry";
import { db } from "./db";
import type { PrintSettings } from "./book/types";
import { legible } from "./design/color";
import { readBook } from "./projects";

/** Was Regal, Liste und 3D-Vorschau von einem Buch wissen müssen. Maße in Millimetern. */
export type ShelfBook = {
  id: string; title: string; revision: number; updated: string;
  print: PrintSettings; pageCount: number; inside: number;
  /** Titelseite */
  width: number; height: number; spine: number;
  colors: { cover: string; ink: string; paper: string };
  font: { family: string; bold: boolean; italic: boolean };
};

export function shelfBook(project: Project): ShelfBook {
  const { print, pages, style } = readBook(project);
  const front = pagePrint(print, 0);
  // Ohne Umschlag wäre der Rücken so weiß wie das Papier und kaum zu unterscheiden: dann die Akzentfarbe des Stils
  const own = spineColor(print, pages[0].background, style);
  const cover = !print.cover && own.toLowerCase() === style.colors.paper.toLowerCase() ? style.colors.accent : own;
  const { font: family, bold, italic } = style.roles.title;
  return {
    id: project.id, title: project.title, revision: project.revision, updated: project.updatedAt.toLocaleDateString("de-DE"),
    print, pageCount: pages.length, inside: pages.length - coverPages(print),
    width: front.width, height: front.height,
    // Ohne eigene Angabe schätzen: 0,2 mm je Seite und zwei Deckel
    spine: print.cover?.spine || Math.round(6 + pages.length * 0.2),
    colors: { cover, ink: legible(style.colors.title, { type: "color", color: cover }), paper: style.colors.paper },
    font: { family, bold, italic },
  };
}

/** Buch, das ein Agent gerade in Arbeit hat: seine letzte Änderung liegt höchstens zehn Minuten zurück. */
export async function heldBook(userId: string): Promise<string | null> {
  const change = await db.agentChange.findFirst({ where: { token: { userId }, project: { ownerId: userId }, at: { gt: new Date(Date.now() - 10 * 60_000) } }, orderBy: { at: "desc" } });
  return change?.projectId ?? null;
}
