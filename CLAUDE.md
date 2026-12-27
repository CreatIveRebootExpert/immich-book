@AGENTS.md

# Fotobuch

Next.js 16, React 19, Prisma/SQLite, sharp, Playwright-Chromium, Ghostscript. Oberfläche, Kommentare und Commits auf Deutsch.

- `npm run check` (Lint, Typen, Unit-Tests), `npm run test:e2e` (baut und testet gegen Nachbauten von Immich und Claude), `npm run test:docker` (Gesamtablauf im Container). Ergebnisse stehen in `docs/MILESTONES.md`.
- **Eine Darstellung:** `src/lib/render/*` erzeugt aus einer Buchseite (Millimeter) neutrale Knoten. Editor und PDF nutzen dieselben. Neue Elemente oder Eigenschaften nur dort ergänzen, nie doppelt.
- **Text** bricht `layoutText` mit fontkit-Metriken um, nicht der Browser.
- **Effekte** rechnet nur `src/lib/imaging/pipeline.ts`; Radien sind relativ zur Bildgröße.
- **Immich** wird nur gelesen, ausschließlich über `src/lib/immich/client.ts` (v3.2 und v4).
- **Claude** (`src/lib/ai/*`) wählt nur Vorlage, Fotos, Hintergrund und Text. Maße rechnet der Solver. Was den Server verlässt, legt allein `describePhoto` in `plan.ts` fest; Bilder nur mit `aiAllowImages`, Namen nur mit `aiAllowNames`. Echte Läufe kosten Geld, Tests nutzen `tests/mock-claude.ts`.
- API-Routen immer mit `route(...)` umhüllen und Projekte über `ownProject` laden (fremde ergeben 404).
