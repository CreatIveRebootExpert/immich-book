# Fotobuch für Immich

Selbst gehosteter Fotobuch-Editor. Er liest Alben, Personen, Orte und Texterkennung aus deinem Immich, ordnet Fotos an und erzeugt druckfertige PDFs in sRGB oder CMYK. Dein eigener KI-Agent kann ihn über MCP bedienen. Immich wird nur gelesen.

## Installation mit Docker

Voraussetzung: Docker und ein erreichbares Immich ab Version 3.2.

```sh
cp .env.example .env
openssl rand -base64 32   # Ergebnis als ENCRYPTION_KEY in .env eintragen
docker compose up -d --build
```

In `.env` außerdem setzen:

| Variable | Bedeutung |
|---|---|
| `IMMICH_URL` | Adresse von Immich, aus Sicht des Containers. Läuft es auf demselben Rechner: `http://host.docker.internal:2283` |
| `APP_URL` | Adresse, unter der die App im Browser geöffnet wird. Weicht sie ab, werden Änderungen abgelehnt |
| `APP_PORT` | Port auf dem Rechner, Standard 3100 |

Öffne danach `APP_URL`. Das erste Konto wird Admin und legt unter „Einstellungen“ weitere an. Richte es sofort ein, denn bis dahin kann das jeder, der die Seite erreicht. Außerhalb des Heimnetzes gehört ein Reverse-Proxy mit HTTPS davor.

## Rechte in Immich

Jeder Nutzer hinterlegt in den Einstellungen einen eigenen API-Key. Nötig sind nur Leserechte: `user.read`, `album.read`, `asset.read`, `asset.view`, `asset.download`, `face.read`, `person.read`. Der Key liegt verschlüsselt in der Datenbank und wird nie an den Browser geschickt.

## Gestaltung

Im Editor unter „Gestaltung“ wählst du einen Buchstil (Farben und Schriften für das ganze Buch) und fügst Formen, Ornamente oder eigene SVG-Grafiken ein. Unter „Vorlagen“ stehen gestaltete Seiten und Doppelseiten. Von eigenen SVG-Grafiken werden nur die Umrisse in einer Farbe übernommen.

## Druck

- Beschnitt, Sicherheitsabstand, Falzzone, Mindestabstand, Zielauflösung und Seitenvielfaches gibt dein Druckdienst vor. Trage sie unter „Druck“ ein.
- „Vorlage der Druckerei“ trägt alle Maße auf einmal ein. Enthalten ist bisher WirmachenDruck, Hardcover A4 hoch mit geradem Rücken. Weitere Vorlagen stehen in `PRINT_TEMPLATES` (`src/lib/book/presets.ts`).
- Mit „Eigener Umschlag mit Buchrücken“ werden erste und letzte Seite zu Titel und Rückseite. Im PDF liegt der Umschlag als ein Bogen vor dem Innenteil; beim Export lassen sich beide auch getrennt ausgeben. Die Bundstärke hängt von Seitenzahl und Papier ab und steht in den Produktdetails der Druckerei. Ohne sie startet kein Export.
- Für CMYK lädst du in den Einstellungen das ICC-Profil des Druckdienstes hoch, zum Beispiel von eci.org. Ist es vorhanden, wählt die Vorlage es selbst aus.
- Vor dem Export meldet die Prüfung unter anderem zu geringe Auflösung, Text im Sicherheitsabstand und Gesichter im Falz.
- Das PDF ist kein zertifiziertes PDF/X. Bestelle vor dem ersten Buch einen Probedruck.

## Agent per MCP

Die App bringt einen MCP-Server unter `APP_URL/api/mcp` mit. Damit legt dein eigener Agent Bücher an, füllt Seiten, ändert Texte und Effekte, prüft und exportiert. Ein Anthropic-Schlüssel in der App ist nicht nötig.

1. In der App unter „Einstellungen“ › „Zugang für Agenten (MCP)“ einen Zugang erstellen.
2. Den angezeigten Befehl im Terminal ausführen. Das Token erscheint nur einmal:

   ```sh
   claude mcp add --transport http fotobuch http://localhost:3100/api/mcp --header "Authorization: Bearer <Token>"
   ```

   `--scope user` macht den Zugang in allen Projekten verfügbar.
3. In Claude Code mit `/mcp` prüfen und zum Beispiel schreiben: „Lege aus dem Album Küste ein Fotobuch mit 24 Seiten an.“

- Was der Agent liest, geht an den Anbieter seines Modells: Titel, Zeiten, Orte, Beschreibungen, Schlagworte. Bilder und Personennamen gibst du je Buch im Editor unter „Freigaben“ frei. Ohne Bildfreigabe gestaltet er allein nach Metadaten.
- Verborgen werden nur Namen, die Immich als Person kennt.
- Vor seinen ersten Änderungen entsteht ein Zwischenstand unter „Versionen“. Gesperrte Seiten ändert er nicht. Bücher, Konten und Schlüssel kann er nicht löschen.
- Ein offener Editor übernimmt Änderungen nach einigen Sekunden.
- Außerhalb des eigenen Rechners nur über HTTPS nutzen, sonst reist das Token im Klartext.

## Anordnung mit Claude (optional)

Standardmäßig aus. Jeder Nutzer kann sie in den Einstellungen mit einem eigenen Anthropic-Schlüssel einschalten und dort wieder abschalten.

„Anordnen“ bietet dann drei Umfänge: ganzes Buch, eine Seite, nur Texte. Vorher siehst du die geschätzten Kosten, danach einen Vorschlag zum Übernehmen oder Verwerfen. Fotos und Personennamen werden nur gesendet, wenn du es für das jeweilige Buch freigibst. Titel, Texte, Zeiten, Orte und Beschreibungen gehen immer mit. Anthropic speichert Anfragen an das verwendete Modell 30 Tage. Entfernt werden nur Namen, die Immich als Person kennt.

## Sicherung

Alles liegt im Volume `immich-book_data`. Sichere es bei gestoppter App und bewahre `ENCRYPTION_KEY` getrennt auf: Ohne ihn müssen alle Nutzer ihre Schlüssel für Immich und Anthropic neu eingeben.

```sh
docker compose stop
docker run --rm -v immich-book_data:/data -v "$PWD":/sicherung debian:bookworm-slim tar czf /sicherung/fotobuch.tgz -C /data .
docker compose start
```

Wiederherstellen bei gestoppter App in ein leeres Volume: gleicher Befehl mit `tar xzf /sicherung/fotobuch.tgz -C /data`.

## Aktualisieren

Erst sichern, dann den neuen Stand holen und `docker compose up -d --build` ausführen. Die Datenbank wird beim Start angepasst.

## Entwicklung

Node 24 und für CMYK Ghostscript (`gs`).

```sh
npm install && npx playwright install chromium
npm run dev          # http://localhost:3100
npm run check        # Lint, Typen, Unit-Tests
npm run test:e2e     # Abläufe im Browser gegen Nachbauten
npm run test:docker  # Gesamtablauf im Container
```
