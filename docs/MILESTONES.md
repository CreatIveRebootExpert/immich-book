# Meilensteine

Ein Meilenstein ist fertig, wenn alle Kriterien belegt sind, Lint, Typprüfung und Tests durchlaufen und der Browser keine unerwarteten Fehler zeigt. Stand: 27.12.2026.

Die automatischen Tests laufen gegen Nachbauten (`tests/mock-immich.ts`, `tests/mock-claude.ts`). Dazu kam am 27.12.2026 ein Probelauf mit dem Testalbum auf dem echten Immich (v4.0.1, 189 Fotos). Die echte Claude-API und ein echter Agent sind noch nicht geprüft; Kriterien, die das verlangen, sind offen.

| Meilenstein | Stand |
|---|---|
| M0 Grundgerüst und Login | fertig |
| M1 Immich | am Testalbum geprüft; Motivsuche, Ort und OCR dort offen |
| M2 Druckeinstellungen | fertig |
| M3 Editor | fertig |
| M4 Text, Hintergründe, Effekte | fertig |
| M5 Druckexport | fertig |
| M6 Automatische Anordnung | mit Nachbau belegt, echter Claude-Lauf offen |
| M7 Gesamtabnahme | im Container mit Nachbauten belegt, Abschluss nach M1, M6 und M8 |
| M8 MCP und Claude-Key als Option | umgesetzt und mit Testclient belegt, echter Agent offen |
| M9 Gestaltung | fertig, mit Nachbauten und im echten Buch belegt |
| M10 Assistent, Kapitel, sparsame Claude-Variante | mit Nachbauten belegt, echtes Album und echter Claude-Lauf offen |

## M0
- [x] `npm run dev` und `docker compose up` liefern eine funktionierende Anmeldung (`ablauf.spec.ts`, Chrome)
- [x] Der erste Nutzer wird Admin und legt weitere an; keine offene Registrierung (`1-konten-immich.spec.ts`)
- [x] Fremde Projekte ergeben 404 auf allen Projektrouten (`1-konten-immich.spec.ts`)

## M1
- [x] Ungültiger Key und fehlende Rechte ergeben je eine verständliche Meldung (Nachbau)
- [x] Bildzahl des Testalbums stimmt mit Immich überein (189), auch über Seitengrenzen (Nachbau: 48 und 200 Fotos)
- [ ] Gesichtsrahmen, Personen, OCR, EXIF, Ort. Am Testalbum belegt: Rahmen (Sichtprüfung, Hoch- und Querformat), Personen, EXIF. Ort und OCR nur im Nachbau, das Album enthält beides nicht
- [ ] Semantische Suche; ohne ML ausgeblendet (Nachbau: v3.2 und v4, mit und ohne ML). Auf dem echten Server geht die Ähnlichkeitssuche; die Motivsuche beantwortet Immich mit Fehler 500, die App meldet das verständlich
- [x] Der API-Key taucht in keiner Browser-Antwort auf

## M2
- [x] Hilfslinien stimmen in Millimetern (`geometry.test.ts`, `2-editor.spec.ts`)
- [x] Formatwechsel erhält Inhalte und meldet neue Konflikte
- [x] Unzulässige Werte werden mit Begründung abgelehnt

## M3
- [x] Verschieben, Skalieren, Drehen, Zuschnitt, Ausrichten, Mehrfachauswahl mit der Maus; das Wichtigste per Tastatur
- [x] Stand nach dem Neuladen identisch
- [x] 50 Schritte zurück und vor sind exakt
- [x] Zwei Tabs überschreiben sich nicht unbemerkt
- [x] 60 Seiten, 200 Fotos: Median 16,6 ms je Ziehschritt, 95 % unter 18,3 ms, höchstens 19,1 ms (Ziel 50 ms)

## M4
- [x] 21 mitgelieferte Schriften mit Umlauten und ß, kein externer Abruf; eigener Upload
- [x] 22 Hintergründe, je Seite oder für das ganze Buch, dazu unscharfes Foto
- [x] Effekte kombinierbar und umkehrbar; Vorschau und Export stimmen überein (siehe M5)

## M5
- [x] TrimBox und BleedBox auf 0,1 mm, alle Schriften eingebettet
- [x] CMYK ohne RGB-Objekte, mit gewähltem Profil, schwarzer Text rein K (gemessen)
- [x] Prüfung meldet dpi, Sicherheitsabstand, Gesicht im Falz, leere Rahmen, fehlende Fotos und Schriftzeichen
- [x] Editor gegen PDF: mittlere Abweichung höchstens 2,01 von 255, stark abweichend höchstens 0,62 % der Bildpunkte (Grenzen 3 und 1 %). Je Streifen ist ein Versatz bis 2 Bildpunkte (0,45 mm) zugelassen, weil Chrome Grundlinien am Bildschirm rastet. Ein Versatz von 1 mm fällt durch.
- [x] 60 Seiten in 10 s mit Fortschritt, abbrechbar

## M6
- [x] Regelbasierte Anordnung ohne KI
- [ ] Ganzes Buch, Seite und nur Texte mit dem Testalbum und echtem Claude (Nachbau: ja)
- [x] Mindestabstände eingehalten, keine erfundenen oder doppelten Fotos, auch bei fehlerhafter Antwort
- [x] „Nur Texte“ verändert keine Geometrie
- [x] Ohne Freigabe enthält die Anfrage keine Bilder, Namen, Dateinamen oder IDs (Test an der ausgehenden Anfrage)
- [x] Umfang und Kosten vorher sichtbar, Lauf abbrechbar
- [x] Ablehnung, abgeschnittene und ungültige Antwort, Rate-Limit lassen das Buch unverändert

## M7
- [x] Ablauf im Container: Konto, Key, Album, Auto-Layout, Claude, Nacharbeit, CMYK-Export, Neustart, Konto löschen (`npm run test:docker`, mit Nachbauten)
- [ ] Derselbe Ablauf mit echtem Immich und Claude (mit echtem Immich, außerhalb des Containers: Album, Auto-Layout, Prüfung und sRGB-Export mit 48 Seiten in 10 s)
- [x] Sicherheitsdurchsicht: alle Routen verlangen Anmeldung und prüfen Besitz, Uploads werden am Inhalt erkannt und unter eigenem Namen abgelegt, Keys sind verschlüsselt. Bekannt: `npm audit` meldet 4 Einträge mit Stufe „high“ in Prismas Kommandozeilenwerkzeug (`effect`, `deepmerge-ts`). Es läuft nur bei Migrationen mit eigenen Dateien und verarbeitet keine Eingaben von Nutzern. Behoben erst mit dem Umstieg auf Prisma 8.
- [x] README deckt Installation, Rechte, Sicherung und Aktualisierung ab

## M8: Bedienung per MCP und Claude-Key als Option (Ergänzung vom 27.12.2026)

**Ziel:** Ein eigener Agent (zum Beispiel Claude Code) gestaltet Bücher über MCP. Er übernimmt dabei selbst die Rolle, die sonst die eingebaute Claude-Anordnung hat. Ein Anthropic-Key ist dafür nicht nötig.

**MCP-Server**
- Endpunkt `/api/mcp` in derselben App (Streamable HTTP, `@modelcontextprotocol/sdk`), also auch im Docker-Container ohne Zusatzdienst.
- Anmeldung mit persönlichem Zugriffstoken: in den Einstellungen erzeugen, einmal sichtbar, nur als Hash gespeichert, mit Ablaufdatum, „nur lesen“ oder „lesen und ändern“, jederzeit widerrufbar. Ein Token sieht nur die Bücher seines Kontos.
- Der Agent bekommt weder Immich- noch Anthropic-Key.
- Werkzeuge:

| Zweck | Werkzeuge |
|---|---|
| Lesen | Alben, Bücher, Fotos mit Metadaten, Motivsuche, Vorlagen, Hintergründe, Schriften |
| Sehen | Seite als Bild, einzelnes Foto verkleinert |
| Gestalten | Buch anlegen, Seiten per Vorlage füllen, ganzes Buch regelbasiert anordnen, Texte, Hintergrund, Effekte und einzelne Elemente ändern |
| Drucken | Druckeinstellungen, Druckprüfung, Export starten, Fortschritt, Download-Link |
| Absichern | Zwischenstand anlegen und wiederherstellen |

- Jede Änderung nennt die Revision, auf der sie beruht; veraltete werden abgelehnt. Vor der ersten Änderung einer Agentensitzung entsteht automatisch ein Zwischenstand. Ein offener Editor zeigt den neuen Stand oder meldet einen Konflikt.
- Gesperrte Seiten kann der Agent nicht ändern. Bücher löschen, Konten und Keys gibt es über MCP nicht.
- **Datenschutz:** Was der Agent liest, geht an dessen Modellanbieter. Es gelten dieselben Freigaben je Buch wie bei Claude: Fotos, Seitenbilder und Personennamen erst nach Freigabe in der App, nicht durch den Agenten.

**Anthropic-Key als Option**
- Die eingebaute Claude-Anordnung ist standardmäßig aus und dann im Editor nicht zu sehen.
- Jeder Nutzer kann sie in den Einstellungen einschalten und seinen eigenen Key hinterlegen (verschlüsselt wie der Immich-Key, widerrufbar). `ANTHROPIC_API_KEY` in `.env` entfällt.

**Kriterien**
- [ ] Ein echter Agent legt über MCP ein Buch aus dem Testalbum an, gestaltet, prüft und exportiert es, ohne Anthropic-Key (mit Testclient und Nachbau: ja, `6-mcp.spec.ts`)
- [x] Ungültige, abgelaufene und widerrufene Token werden abgelehnt; „nur lesen“ kann nichts ändern; fremde Bücher ergeben „nicht gefunden“
- [x] Ohne Freigabe enthält keine MCP-Antwort Bilder oder Personennamen (Test an der Antwort)
- [x] Mindestabstände, gesperrte Seiten und Revisionen gelten wie im Editor; der Zwischenstand stellt den Ausgangsstand exakt wieder her
- [x] Ohne aktivierten Key ist die Claude-Anordnung unsichtbar, die API lehnt sie ab, alles andere funktioniert
- [x] Key hinterlegen, abschalten und entfernen wirkt sofort; der Key taucht in keiner Antwort auf
- [x] README beschreibt die Einrichtung für Claude Code; der Gesamtablauf im Container enthält MCP

Belege: `6-mcp.spec.ts`, `edits.test.ts`, `ablauf.spec.ts`. Verborgen werden nur Namen, die Immich als Person kennt.

## M9: Gestaltung (Ergänzung vom 27.12.2026)

**Ziel:** Seiten wie in einem gestalteten Reisebuch: Ornamente bis über den Falz, Schreibschrift-Titel, Sofortbild, Text mit Silbentrennung. Alles gilt gleich für Editor, PDF und MCP.

**Kriterien**
- [x] 19 eigene Ornamente, dazu eigene SVG-Grafiken (nur Umrisse, einfarbig); Farbe, Drehung, Spiegelung und Deckkraft einstellbar
- [x] Linie, Rechteck und Kreis; Fotorahmen als Sofortbild mit Bildunterschrift und Schatten
- [x] Buchstil aus Farben und Textrollen; ein Wechsel ändert das ganze Buch, eigene Änderungen und gesperrte Seiten bleiben
- [x] Gestaltete Vorlagen halten in allen geprüften Stilen und Formaten die Druckprüfung ein
- [x] Elemente können über den Falz auf die Nachbarseite reichen
- [x] Silbentrennung und Absatzabstand
- [x] Editor und PDF stimmen im Bildvergleich überein; das CMYK-PDF enthält kein RGB
- [x] MCP kann Stil, Vorlagen und alle Elemente setzen; Namen in Bildunterschriften bleiben ohne Freigabe verborgen
- [x] Doppelseite nach dem Vorbild im Buch „Probelauf“ mit Fotos aus dem Testalbum, PDF gegen Editor verglichen (Sichtprüfung in Chrome und am sRGB-PDF, 30 Seiten, 55 Fotos, Druckprüfung ohne Meldung)

Belege: `design.test.ts`, `edits.test.ts`, `7-gestaltung.spec.ts`.

### Nachtrag: HDR-Fotos

HEIF-Fotos mit HDR (PQ oder HLG) erschienen grau, weil Immichs Vorschau die HDR-Werte unverändert als sRGB ausgibt.
- [x] Die App erkennt HDR an der Farbkennung des Hauptbilds und rechnet das 10-Bit-Original nach sRGB um (Lichter nach ITU-R BT.2390)
- [x] Editor, PDF, MCP und Bilder für Claude nutzen dieselbe Umrechnung; normale Fotos bleiben unverändert
- [x] Ist das Original nicht lesbar oder in Immich bearbeitet, bleibt es bei Immichs Fassung
- [x] Läuft im fertigen Build und im Container

Belege: `hdr.test.ts`, `3-druck.spec.ts`, `ablauf.spec.ts`; am Testalbum per Sichtprüfung, auch gegen Vorschauen, die Immich selbst schon richtig umgerechnet hatte. HLG ist nur rechnerisch geprüft, dafür lag kein Foto vor. Der erste Aufruf dauert je HDR-Foto ein bis zwei Sekunden, danach kommt es aus dem Cache.

### Nachtrag: Vorlagen der Druckerei und Umschlag

- [x] Vorlage „WirmachenDruck: Hardcover A4 hoch, gerader Rücken“ setzt Maße, Beschnitt, Sicherheitslinien und CMYK; das Farbprofil wählt sie aus den hochgeladenen aus
- [x] Bogenmaße und Sicherheitslinien entsprechen der PDF-Vorlage der Druckerei: Umschlag (460 + B) × 332 mm, Innenseiten 216 × 303 mm
- [x] Titel, Buchrücken und Rückseite liegen auf einem Bogen; Text und Farbe des Rückens sind einstellbar, Elemente können über den Rücken laufen
- [x] Ohne Bundstärke gibt es keinen Export
- [x] Ein Formatwechsel legt den Umschlag an und löst ihn wieder auf, ohne Inhalte oder Doppelseiten zu verlieren
- [x] Editor und PDF stimmen auf der Titelseite im Bildvergleich überein; das CMYK-PDF enthält kein RGB
- [x] MCP kennt Umschlag und Vorlagen

Belege: `cover.test.ts`, `8-umschlag.spec.ts`. Nicht geprüft: die Annahme durch die Druckerei und ein echter Druck.

## M10: Assistent, Kapitel, sparsame Claude-Variante (Ergänzung vom 29.12.2026)

**Ziel:** Ein neues Buch kommt fertig gestaltet aus einem Assistenten. Der Code ordnet an, Claude liefert dabei nur Wörter und braucht deshalb wenige Tokens. Der Agent per MCP behält alle Werkzeuge.

**Kriterien**
- [x] Kapitel aus Pausen und Ortswechseln, mit Kapitelseite aus Datum und Ort; im Editor, über `auto_layout` und im Assistenten, jeweils abschaltbar
- [x] Der Assistent fragt Album, Fotoauswahl, Titel, Druck, Umfang, Buchstil, Schriften, Titelseite und Kapitel ab; die Vorschau nutzt denselben Renderer wie Editor und Druck
- [x] Sparsam sendet je Kapitel nur eine Zusammenfassung, nie Bilder, Dateinamen, IDs oder verborgene Namen; Kosten sind vor dem Lauf sichtbar
- [ ] Die Schwellen (6 Stunden, 1 Stunde, 5 Fotos, 4 Seiten) passen am echten Album
- [ ] Qualität und Kosten der Texte mit echtem Claude

Belege: `chapters.test.ts`, `plan.test.ts`, `5-claude.spec.ts`, `9-assistent.spec.ts`, `ablauf.spec.ts`.

### Nachtrag: gesperrte Personen

- [x] Je Buch wählbar, im Assistenten und im Editor; Fotos ab 3 Gesichtern bleiben, sonst Zuschnitt oder weglassen
- [x] Automatik, Claude und MCP meiden sie; von Hand bleibt Einfügen möglich, mit Markierung und Warnung in der Druckprüfung
- [ ] Zuschnitt am echten Album per Sichtprüfung

Belege: `blocked.test.ts`, `9-assistent.spec.ts`.

### Nachtrag: Seitenrhythmus

- [x] Drei Stufen im Assistenten, im Anordnen-Dialog und in `auto_layout`
- [x] Vollbilder, randlose Mosaike, Sofortbild-Collagen ohne verdeckte Gesichter, Panoramen über die Doppelseite, Ornamente
- [x] Bei Platzmangel entfallen große Seiten, nicht Fotos; die App schlägt mehr Seiten vor
- [ ] Gefällt am echten Album (Sichtprüfung)

Belege: `rhythm.test.ts`; Sichtprüfung im Browser mit dem großen Testalbum.

### Nachtrag: Serien

- [x] Ähnliche Fotos kurz nacheinander bilden eine Serie; Automatik und Claude nehmen nur das beste
- [x] Serienübersicht im Assistenten und im Editor, Wahl je Buch; MCP zeigt Serien und Aussortierte
- [ ] Serien und Schwellen am echten Buch per Sichtprüfung

Belege: `series.test.ts`, `9-assistent.spec.ts`, `5-claude.spec.ts`.

## M11: Bibliothek in 3D

- [x] Startseite als Raum: eigene Bücher im Regal (Rücken mit Titel, Farbe und Schrift des Buchstils, Dicke nach Seitenzahl), je Druckformat ein Blanko auf dem Tisch
- [x] Buch anklicken: Bearbeiten, Durchblättern, Löschen; Blanko öffnet den Assistenten mit diesem Format
- [x] Holzfigur als KI-Agent: wartet ohne Zugang, überlegt mit Zugang, hält das Buch, das ein Agent in den letzten 10 Minuten geändert hat
- [x] Klick auf die Figur öffnet ein halbtransparentes Fenster mit dem MCP-Zugang; solange das Token zu sehen ist, schließt nur ✕
- [x] 3D-Vorschau zum Durchblättern, mit denselben Seitenbildern wie Druck und `view_page`
- [x] Listenansicht für Tastatur, Vorlesen, schmale Fenster und Geräte ohne WebGL; bei „weniger Bewegung“ steht die Figur still und die Seiten blenden
- [x] Alles im Code modelliert, keine externen Modelle, Schriften oder Abrufe; three.js lädt nur auf Startseite und Vorschau
- [ ] Gefällt mit den eigenen Büchern (Sichtprüfung)
- [ ] Flüssig auf dem eigenen Rechner und Tablet

Belege: `10-bibliothek.spec.ts`; Sichtprüfung per Bildschirmfoto mit dem Test-Immich.

### Nachtrag: Vollbild, Liquid-Design, gebundenes Buch

- [x] Der Raum füllt das Fenster; Einstellungen (Zahnrad), Liste (Karteikasten), Abmelden (Tür), Immich verbinden (Stecker), Regalwechsel und die Aktionen am Buch sind 3D-Gegenstände, per Tastatur weiter erreichbar
- [x] Liquid-Design für Knöpfe, Karten, Felder, Kopfzeilen und Dialoge der ganzen App
- [x] 3D-Vorschau mit hartem, überstehendem Einband, V-förmig aufgeschlagen: die leichtere Hälfte angehoben, Seiten in den Falz, gerundeter Rücken mit Kapitalband
- [ ] Gefällt mit den eigenen Büchern (Sichtprüfung)

Belege: `10-bibliothek.spec.ts`; Sichtprüfung per Bildschirmfoto mit dem Test-Immich.

## M12: Anmeldung über Immich (Ergänzung vom 30.12.2026)

- [x] Keine eigenen Passwörter mehr; die App nutzt das OAuth, das in Immich eingerichtet ist, mit Zustand und PKCE
- [x] Der API-Key entsteht bei der Anmeldung, nur mit Leserechten; die Immich-Sitzung wird sofort beendet
- [x] Admin-Recht und Name folgen Immich bei jeder Anmeldung
- [x] Bestehende Konten werden über ihren API-Key gefunden oder in den Einstellungen verbunden
- [x] Abgebrochene, abgelehnte und untergeschobene Anmeldungen führen zu keiner Sitzung
- [ ] Anmeldung mit echtem Immich und Google (mit Nachbauten: ja)

Belege: `accounts.test.ts`, `client.test.ts`, `1-konten-immich.spec.ts`, `ablauf.spec.ts`.

## M13: Kapitel als Reise (Ergänzung vom 30.12.2026)

- [x] Schritt „Kapitel“ mit drei Modi: Blanko, Intelligent (voreingestellt), Reise
- [x] Karte im Kartenstil von Immich mit Fotospots, Sammelspots samt Zeitraum und Strecken; ohne WebGL bleibt die Kapitelliste
- [x] Sammelspot mit Radius und Name, mit Vorschlägen aus der Ortssuche von Immich; ein Kapitel je Besuch
- [x] Neun Verkehrsmittel als eigene Icons, vorab geschätzt aus Entfernung und Zeit
- [x] Icon auf der Kapitelseite und Routenseite im Buch, einzeln zuschaltbar
- [x] Zu wenige Seiten werden gemeldet, nichts wird still zusammengelegt
- [x] Koordinaten gelangen weder ins gespeicherte Buch noch zu Claude
- [x] Strecken übers Meer werden erkannt und nach Tempo als Schiff oder Flugzeug geschätzt
- [x] Punkte und Sammelspots lassen sich unabhängig vom Radius verknüpfen, auf der Karte und in der Liste
- [x] Routenseite mit Karte im Buchstil, benannt sind nur die Sammelspots
- [x] Meer, Wiese, Wald, Wüste, Gebirge und Eis in Landschaftsfarben im Ton des Buchstils, auch nach einem Stilwechsel; nahe Ausschnitte mit Tälern und Gipfeln aus Satellitendaten
- [x] Karte der Routenseite in einem Rahmen passend zum Buchstil, wählbar oder ohne; sieben Schmuckrahmen auch für Fotos und Flächen, darunter eine alte ausgerollte Landkarte
- [ ] Schätzung und Vorschläge passen zu eigenen Reisen (Sichtprüfung mit echtem Immich)

Belege: `trip.test.ts`, `setup.test.ts`, `world.test.ts`, `cover.test.ts`, `client.test.ts`, `9-assistent.spec.ts`; Sichtprüfung der Karte per Bildschirmfoto mit dem echten Kartenstil und dem Test-Immich.
