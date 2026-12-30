@AGENTS.md

# Fotobuch

Next.js 16, React 19, Prisma/SQLite, sharp, Playwright-Chromium, Ghostscript. Oberfläche, Kommentare und Commits auf Deutsch.

## Arbeitsablauf

1. **Issue:** Aus jeder Anforderung wird zuerst ein GitHub-Issue auf Deutsch (`gh issue create`): Ziel und Abnahmekriterien. Vorher nach einem passenden offenen Issue suchen; unabhängige Anforderungen bekommen je ein eigenes.
2. **Branch:** Je Issue ein Branch von aktuellem `origin/main`, benannt `<nummer>-<stichwort>`. Nie direkt auf `main` arbeiten: Ein Push dorthin löst ein Deployment aus, außer er ändert nur Dokumentation (`paths-ignore` in `deploy.yml`).
3. **Commit:** Nach jeder abgeschlossenen Änderung ohne Rückfrage committen, vorher `npm run check` (bei reinen Textänderungen nicht nötig). Nur eigene Änderungen aufnehmen, nichts uncommittet liegen lassen.
4. **Pull Request:** Branch pushen und PR gegen `main` öffnen, mit `Closes #<nummer>` in der Beschreibung. Nacharbeiten kommen in denselben Branch. Zusammengeführt wird nur auf ausdrücklichen Wunsch des Nutzers.

Das Repository ist öffentlich: keine persönlichen Daten, Schlüssel, privaten Adressen oder Fotos in Issues, Commits und PRs. Reine Fragen brauchen kein Issue.

## Regeln im Code

- `npm run check` (Lint, Typen, Unit-Tests), `npm run test:e2e` (baut und testet gegen Nachbauten von Immich und Claude), `npm run test:docker` (Gesamtablauf im Container). Ergebnisse stehen in `docs/MILESTONES.md`.
- **Eine Darstellung:** `src/lib/render/*` erzeugt aus einer Buchseite (Millimeter) neutrale Knoten. Editor und PDF nutzen dieselben. Neue Elemente oder Eigenschaften nur dort ergänzen, nie doppelt.
- **Umschlag** (`print.cover`, `src/lib/book/cover.ts`): Seite 0 ist der Titel, Seite 1 die Rückseite, ab Index 2 der Innenteil. Maße einer Seite immer über `pagePrint(print, index)`, Namen über `pageLabel`, Formatwechsel über `reformat`. Druckereivorlagen stehen in `PRINT_TEMPLATES`.
- **Text** bricht `layoutText` mit fontkit-Metriken um, nicht der Browser.
- **Gestaltung** (`src/lib/design/*`): Farben und Schriften kommen aus dem Buchstil über Textrollen, Ornamente aus `ornaments.ts`. Fremde SVG nur über `svg.ts`.
- **Rahmen** (`design/frames.ts`, gezeichnet in `render/frames.ts`): `frame` an Foto und Rechteck, das Sofortbild bleibt ein eigenes Feld. Ränder nur über `pictureRect`/`frameInsets`, Farben über `frameColors`, damit `restyle` greift. Der passende Rahmen folgt dem Leitmotiv des Stils (`styleFrame`). Ein Stilwechsel ändert die Farben, nie die Art. Zufall nur über `noise`.
- **Effekte** rechnet nur `src/lib/imaging/pipeline.ts`; Radien sind relativ zur Bildgröße.
- **Ausgangsbilder** holen nur `screenSource` und `printSource` (`imaging/source.ts`). HDR-Fotos (PQ/HLG) rechnen sie aus dem Original um (`hdr.ts`, im Thread `hdr-worker.ts`), nie aus Immichs Vorschau: Die ist mal umgerechnet, mal nicht. Ändert sich die Umrechnung, die Cache-Kennung dort, in `preview.ts` und `v` in `imageUrl` hochzählen.
- **Immich** wird nur gelesen, ausschließlich über `src/lib/immich/client.ts` (v3.2 und v4). Einzige Ausnahme ist der API-Key, den die Anmeldung anlegt.
- **Anmeldung** (`src/lib/login.ts`, `signIn` in `accounts.ts`) nur über das OAuth von Immich, keine eigenen Passwörter. Konten hängen an `User.immichId`, nie am Namen. Die Immich-Sitzung wird nicht gespeichert.
- **Claude** (`src/lib/ai/*`) wählt nur Vorlage, Fotos, Hintergrund und Text. Maße rechnet der Solver. Im Modus `chapters` (sparsam) ordnet allein der Code an und Claude liefert nur Kapiteltexte, ohne Bilder. Was den Server verlässt, legt allein `describePhoto` in `plan.ts` fest (`describeChapter` fasst nur dessen Angaben zusammen); Bilder nur mit `aiAllowImages`, Namen nur mit `aiAllowNames`. Echte Läufe kosten Geld, Tests nutzen `tests/mock-claude.ts`.
- **Kapitel und Assistent:** `arrangeBook` (`layout/chapters.ts`) ist die eine Anordnung für Editor, MCP, Assistent und Claude-Sparmodus. Die Aufteilung hängt nie von den Texten ab. `composeBook` (`book/setup.ts`) baut aus den Antworten des Assistenten Vorschau und Buch.
- **Reise** (`book/trip.ts`): `planTrip` rechnet Spots, Sammelspots, Besuche (= Kapitel) und Strecken, gleich in Browser und Server. Vorn in `places` steht der zuletzt bearbeitete Sammelspot und gewinnt; `links` (einzeln verknüpfte Spots) gehen vor jedem Radius. Gilt nur in `composeBook`, nicht für Editor und MCP. Verkehrsmittel-Icons stehen in `design/transport.ts`, die Routenseite in `design/route.ts`.
- **Koordinaten** (`Asset.gps`) sind flüchtig: `albumAssets` liefert sie nur auf Wunsch (`withGps`), sie dürfen weder ins gespeicherte Buch noch zu MCP oder Claude.
- **Weltkarte** (`src/lib/geo/*`, `public/geo/welt.json` aus `scripts/weltkarte.mjs`, Natural Earth): Landmassen für „übers Meer“ und Umrisse der Routenseite. Browser und Server müssen `world` beide an `composeBook` geben, sonst schätzen sie verschieden. Fehlt eine Brücke, in `LINKS` im Skript ergänzen. Landschaften liegen als Raster in `public/geo/landschaft.bin` (`scripts/landschaft.mjs`), für nahe Ausschnitte feiner in `public/geo/fein` (`scripts/landschaft-fein.mjs`), `tripWorld` lädt sie für Browser und Server; `cover.ts` macht Umrisse daraus; die Küste schneidet das Meer, das darüber liegt. Kartenfarben nur aus der Stilpalette oder `landColors` (`design/landscape.ts`), damit `restyle` greift.
- **Karte** (`components/trip/TripMap.tsx`): maplibre nur über `next/dynamic`, Kartenbild nur im Browser und nie im Druck. Alles auf der Karte muss auch in der Kapitelliste gehen. Verkehrsmittel zeigen nur Icons, der Name steht im `aria-label`.
- **Seitenrhythmus** (`layout/rhythm.ts`): Stufen `calm` (nur Raster, `fillSlots`), `varied`, `creative`. Vorlagen mit `mosaic` wählt nur der Rhythmus, `rankTemplates` übergeht sie. Bei Platzmangel entfallen große Seiten, nicht Fotos.
- **MCP** (`src/lib/mcp/*`, `/api/mcp`): Änderungen nur über `changeBook`, das Revision, Sperren und Zwischenstand sichert. Freie Texte in Antworten gehen durch `say`, Fotos nur als `key`. Seiten zählen dort wie im Editor (`pageRef`, `pageIndex`): Der Umschlag heißt `titel` und `rueckseite`, Seite 1 ist die erste Innenseite.
- **Anthropic-Schlüssel** gehört dem Nutzer (`ai/key.ts`), nie der Umgebung.
- **Gesperrte Personen** (`Project.blockedPeople`, `book/blocked.ts`): `avoidBlocked` vermerkt an jedem Foto `avoid` (Zuschnitt oder weglassen), ohne sonst etwas zu ändern. `readBook` rechnet den Vermerk neu; wer Fotos aus Immich holt, muss `avoidBlocked` selbst anwenden. Ausschnitte nur über `smartCrop`, Format und Auflösung über `shownSize`, Gesichter über `visibleFaces`. Die Liste ändert kein MCP-Werkzeug.
- **Serien** (`book/series.ts`): `annotate` (`selection.ts`) vermerkt `series` an jedem Foto; die Automatik filtert über `usable`. Messwerte (`imaging/look.ts`) liegen im Bild-Cache, nie im Buch; ändert sich die Messung, `look2` in `selection.ts` hochzählen.
- **3D** (`components/scene/*`): Startseite (`Room.tsx`) und Vorschau (`Preview.tsx`), alles im Code modelliert. three.js nur über `next/dynamic`, nie im Editor. Seitenbilder kommen aus `export/draw.ts` wie bei `view_page`; ändert sich ihre Darstellung, `VERSION` in der Vorschau-Route hochzählen. Alles Anklickbare braucht zusätzlich einen Knopf für die Tastatur. Im Raum gibt es keine HTML-Knöpfe: neue Aktionen als Gegenstand (`Things.tsx`).
- **Oberfläche** im Liquid-Design: Glas über `.glass`, `.card`, `.btn` in `globals.css`, nicht je Komponente.
- API-Routen immer mit `route(...)` umhüllen (Ausnahmen: `/api/mcp`, `/api/auth/callback`) und Projekte über `ownProject` laden (fremde ergeben 404).
