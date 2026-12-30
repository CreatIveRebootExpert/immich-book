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
| `DATA_PATH` | Optional: absoluter Pfad eines Ordners für alle Daten. Ohne Angabe liegen sie im Volume `immich-book_data` |

Außerhalb des Heimnetzes gehört ein Reverse-Proxy mit HTTPS davor.

## Anmeldung

Die App hat keine eigenen Passwörter. Sie nutzt die OAuth-Anmeldung, die in Immich eingerichtet ist (dort unter Verwaltung › Einstellungen › OAuth), zum Beispiel mit Google.

1. In Immich muss OAuth eingeschaltet sein, und der Immich-Server muss den Anbieter erreichen.
2. Trage beim Anbieter, im selben OAuth-Client wie für Immich, eine weitere Weiterleitungsadresse ein: `APP_URL` gefolgt von `/api/auth/callback`, also etwa `https://fotobuch.example.org/api/auth/callback`. Google verlangt HTTPS und eine echte Domain, außer bei `localhost`.
3. Öffne `APP_URL` und wähle „Mit Immich anmelden“.

Konten entstehen bei der ersten Anmeldung. Herein kommt jeder, der sich in Immich per OAuth anmelden kann; ist dort „Auto Register“ an, auch neue Nutzer. Wer in Immich Admin ist, ist es nach der nächsten Anmeldung auch hier.

**Umstieg von eigenen Passwörtern:** Bei der ersten Anmeldung findet die App das bisherige Konto über seinen gespeicherten API-Key. Ist der Key nicht mehr gültig, verbinde das Konto in einem noch angemeldeten Browser unter „Einstellungen“ mit Immich, sonst entsteht ein neues, leeres Konto.

## Rechte in Immich

Bei der Anmeldung legt die App in Immich für den Nutzer einen API-Key „Fotobuch“ an, nur mit Leserechten: `user.read`, `album.read`, `asset.read`, `asset.view`, `asset.download`, `face.read`, `person.read`. Der Key liegt verschlüsselt in der Datenbank und wird nie an den Browser geschickt. Wird er in Immich gelöscht, entsteht bei der nächsten Anmeldung ein neuer; die Immich-Sitzung selbst beendet die App sofort. Beim Löschen eines Kontos bleibt der Key in Immich bestehen und muss dort entfernt werden.

## Startseite

Die Startseite ist ein Raum, der das ganze Fenster füllt: Im Regal stehen deine Bücher, auf dem Tisch liegt je Format ein Blanko für ein neues. Ein Klick auf ein Buch zieht es heraus (Bearbeiten, Durchblättern, Löschen). Auch die übrigen Knöpfe sind Gegenstände: das Zahnrad für die Einstellungen, der Karteikasten für die Liste, die Tür zum Abmelden. Die Holzfigur ist dein KI-Agent; ein Klick auf sie öffnet den MCP-Zugang. Hat ein Agent in den letzten 10 Minuten ein Buch geändert, hält sie es in der Hand.

„Durchblättern“, im Editor „3D-Vorschau“, zeigt das Buch mit festem, überstehendem Einband aufgeschlagen wie ein echtes: Die leichtere Hälfte steht schräg, die Seiten laufen in den Falz, darunter der runde Rücken mit Kapitalband. Blättern durch Ziehen, Klicken oder Pfeiltasten.

Zwischen Raum und Liste wechselst du im Raum mit dem Karteikasten, in der Liste mit „Raum“. Auf schmalen Fenstern und ohne WebGL ist die Liste voreingestellt.

## Neues Buch

Ein Assistent fragt nacheinander Album, gesperrte Personen, Serien, Titel, Druckformat, Umfang, Gestaltung (Buchstil, Schriften, Titelseite) und Kapitel ab und zeigt dabei eine Vorschau. Danach ist das Buch fertig angeordnet. „Leeres Buch anlegen“ überspringt die Anordnung.

Im Schritt „Kapitel“ gibt es drei Modi:

- **Blanko:** keine Kapitelseiten.
- **Intelligent** (voreingestellt): Die App erkennt Kapitel an Pausen und Ortswechseln.
- **Reise:** Eine Karte zeigt die Fotospots, und jeder Aufenthalt wird ein Kapitel. Kehrst du an einen Ort zurück, ist das ein neues Kapitel. Dafür braucht mindestens ein Foto einen Aufnahmeort.

Bei „Reise“ sind nahe Spots schon zu Sammelspots zusammengefasst. Ein Klick auf einen Punkt ändert Name (mit Vorschlägen aus der Ortssuche von Immich) und Radius, ein Klick auf eine Strecke das Verkehrsmittel. Über „Verknüpfen“ nimmst du einzelne Punkte oder ganze Sammelspots dazu, ohne den Radius zu vergrößern. Gestrichelte Strecken hat die App aus Entfernung und Zeit geschätzt. Liegen zwei Orte auf getrennten Landmassen ohne Brücke oder Tunnel, kommen nur Schiff und Flugzeug infrage; das Tempo entscheidet. Fähren zwischen Orten, die auch über Land verbunden sind, erkennt sie nicht. Motorrad, Bus und Seilbahn wählst du immer selbst. Auf Wunsch stehen das Verkehrsmittel der Anreise auf der Kapitelseite und die Route auf einer eigenen Seite, vor einer Karte in den Farben des Buchstils, die nur deine Sammelspots benennt. Die Reise gilt nur beim Anlegen; „Anordnen“ im Editor teilt wie „Intelligent“ auf.

Den Kartenstil gibt Immich vor. Dein Browser lädt ihn und die Kartenkacheln direkt beim Anbieter, ohne eigene Einstellung `tiles.immich.cloud`. Der Anbieter sieht deine IP-Adresse und den gezeigten Kartenausschnitt, aber keine Fotos. Das geschieht nur im Modus „Reise“.

Im Modus „Intelligent“ beginnt ein Kapitel nach einer Pause von mindestens 6 Stunden, oder nach einem Ortswechsel mit mindestens 1 Stunde Pause. Es hat mindestens 5 Fotos, und je Kapitel sind 4 Seiten nötig. Jedes beginnt mit einer Kapitelseite mit Datum und Ort. Dieselbe Anordnung steht im Editor unter „Anordnen“ und im MCP-Werkzeug `auto_layout`.

## Abwechslung beim Anordnen

Im Assistenten (Schritt „Umfang“), unter „Anordnen“ und im MCP-Werkzeug `auto_layout` gibt es drei Stufen:

- **Ruhig:** gleichmäßige Raster mit Rand.
- **Abwechslungsreich** (voreingestellt): dazwischen Vollbilder, randlose Mosaike, Sofortbild-Collagen und Panoramen über die Doppelseite.
- **Kreativ:** mehr Collagen und Panoramen, mit Ornamenten.

Große Bilder brauchen Seiten. Reicht der Platz nicht, werden sie seltener, statt dass Fotos wegfallen, und die App schlägt eine Seitenzahl vor. Vollbilder und Panoramen bekommen nur Fotos mit genug Auflösung, Panoramen außerdem nur solche ohne Gesicht im Falz.

## Serien

„Aus Serien nur das beste Foto“ ist voreingestellt, im Assistenten im Schritt „Serien“ und unter „Anordnen“. Eine Serie sind ähnliche Fotos mit höchstens 30 Sekunden Abstand zum vorigen, oder was Immich als Duplikat meldet. Ein Favorit oder die höhere Bewertung gewinnt, sonst die Schärfe (vor allem der Gesichter), bei Gleichstand mehr Gesichter.

- Die übrigen Fotos verwenden Anordnung und Claude nicht. Ein MCP-Agent sieht sie als „aussortiert“ und darf sie trotzdem wählen. In der Fotoleiste sind sie als „Serie“ markiert.
- Im Schritt „Serien“ und im Editor unter „Serien“ wählst du je Buch ein anderes Foto oder behältst mehrere.
- Jedes Foto wird einmal auf dem Server vermessen, ohne KI-Modell. Beim ersten Mal dauert das bei großen Alben spürbar.
- Geschlossene Augen oder ein ungünstiger Gesichtsausdruck werden nicht erkannt.

## Gesperrte Personen

Je Buch wählst du Personen aus, die nicht hinein sollen: im Assistenten im Schritt „Personen“, später im Editor unter „Personen“. Zur Wahl stehen die Personen, die Immich auf den Fotos erkannt hat.

- Fotos ab 3 Gesichtern bleiben, wie sie sind.
- Bei 1 oder 2 Gesichtern schneidet die App die Person seitlich weg, sofern die andere ganz im Bild bleibt. Sonst lässt sie das Foto weg.
- Anordnung, Claude und MCP-Agenten halten sich daran. Von Hand kannst du die Fotos weiter einfügen; sie sind in der Fotoleiste markiert, und die Druckprüfung warnt, wenn die Person zu sehen ist.
- In einem vorhandenen Buch verteilt erst „Anordnen“ die Fotos neu.

Der Zuschnitt schätzt die Körperbreite aus der Größe des Gesichts. Sieh dir beschnittene Fotos vor dem Druck an.

## Gestaltung

Im Editor unter „Gestaltung“ wählst du einen Buchstil (Farben und Schriften für das ganze Buch) und fügst Formen, Ornamente oder eigene SVG-Grafiken ein. Unter „Vorlagen“ stehen gestaltete Seiten und Doppelseiten; für ihre Fotos wählst du dort den Rahmen. Neben dem Sofortbild gibt es feine Linien, eine alte ausgerollte Landkarte, Blütenecken, Holz, Tau, Art déco und Briefmarke, für Fotos unter „Eigenschaften“ und als freien Rahmen unter „Gestaltung“. Die Karte der Routenseite bekommt den Rahmen, der zum Buchstil passt, oder einen selbst gewählten. Von eigenen SVG-Grafiken werden nur die Umrisse in einer Farbe übernommen.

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
- Seitenzahlen sind dieselben wie im Editor. Ein eigener Umschlag zählt nicht mit, der Agent spricht ihn als „titel“ und „rueckseite“ an.
- Ein offener Editor übernimmt Änderungen nach einigen Sekunden.
- Außerhalb des eigenen Rechners nur über HTTPS nutzen, sonst reist das Token im Klartext.

## Anordnung mit Claude (optional)

Standardmäßig aus. Jeder Nutzer kann sie in den Einstellungen mit einem eigenen Anthropic-Schlüssel einschalten und dort wieder abschalten.

„Anordnen“ bietet dann vier Umfänge: sparsam, ganzes Buch, eine Seite, nur Texte. Vorher siehst du die geschätzten Kosten, danach einen Vorschlag zum Übernehmen oder Verwerfen.

- **Sparsam** (vorausgewählt, auch als letzter Schritt im Assistenten): Die App ordnet selbst an, Claude schreibt nur Titel und Text je Kapitel. Gesendet werden Buchtitel, Anlass und je Kapitel Zeitraum, Orte, Fotozahl, bis zu drei Beschreibungen, Schlagworte und freigegebene Namen, nie Fotos. Im Modus „Reise“ kommen die Namen der Sammelspots dazu, aber keine Koordinaten und keine Verkehrsmittel.
- **Ganzes Buch, Seite, nur Texte:** Claude bekommt Angaben zu jedem Foto. Titel, Texte, Zeiten, Orte und Beschreibungen gehen immer mit, Fotos nur, wenn du sie für das Buch freigibst.

Personennamen werden in allen Fällen nur gesendet, wenn du sie für das Buch freigibst. Entfernt werden nur Namen, die Immich als Person kennt. Anthropic speichert Anfragen an das verwendete Modell 30 Tage.

## Sicherung

Alles liegt im Volume `immich-book_data`. Sichere es bei gestoppter App und bewahre `ENCRYPTION_KEY` getrennt auf: Ohne ihn müssen sich alle Nutzer neu anmelden und ihren Anthropic-Schlüssel neu eingeben.

```sh
docker compose stop
docker run --rm -v immich-book_data:/data -v "$PWD":/sicherung debian:bookworm-slim tar czf /sicherung/fotobuch.tgz -C /data .
docker compose start
```

Wiederherstellen bei gestoppter App in ein leeres Volume: gleicher Befehl mit `tar xzf /sicherung/fotobuch.tgz -C /data`.

Ist `DATA_PATH` gesetzt, steht in beiden Befehlen dieser Pfad anstelle von `immich-book_data`.

### Daten in einen Ordner umziehen

Der Ordner muss dem Nutzer 1000 gehören, unter dem die App läuft. Lege ihn auf ein lokales Dateisystem, nicht auf eine Netzwerkfreigabe: SQLite braucht verlässliche Dateisperren. Kopiere die Daten, bevor du `DATA_PATH` setzt, sonst startet die App mit einer leeren Datenbank.

```sh
docker compose stop
mkdir -p /srv/immich-book && chown 1000:1000 /srv/immich-book
docker run --rm -v immich-book_data:/alt:ro -v /srv/immich-book:/neu debian:bookworm-slim cp -a /alt/. /neu/
```

Trage dann `DATA_PATH=/srv/immich-book` in `.env` ein und starte mit `docker compose up -d`. Das alte Volume bleibt unverändert, bis du es selbst löschst.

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

## Lizenz

Copyright (C) 2026 CreatIveRebootExpert. Der Code steht unter der [GNU AGPL, Version 3](LICENSE) (`AGPL-3.0-only`). Wer eine veränderte Fassung weitergibt oder anderen über das Netz anbietet, muss deren Quellcode zugänglich machen.

Die Karte der Routenseite (`public/geo/welt.json`) stammt aus [Natural Earth](https://www.naturalearthdata.com) und ist gemeinfrei. `scripts/weltkarte.mjs` baut sie neu. Die Landschaftsfarben (`public/geo/landschaft.bin`, gebaut von `scripts/landschaft.mjs`) stammen aus dem Reliefbild Natural Earth I und den Höhendaten ETOPO5 der NOAA, beide ebenfalls gemeinfrei. Für nahe Ausschnitte liegen feinere Kacheln in `public/geo/fein` (gebaut von `scripts/worldcover.mjs` und `scripts/landschaft-fein.mjs`), abgeleitet aus [ESA WorldCover 2021](https://esa-worldcover.org) unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

Die Schriften in `public/fonts` haben eigene Lizenzen, siehe `public/fonts/licenses`.

Dies ist ein inoffizielles Projekt und nicht mit Immich verbunden. Sicherheitslücken bitte wie in [SECURITY.md](SECURITY.md) beschrieben melden.
