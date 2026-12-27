# Meilensteine

Ein Meilenstein ist fertig, wenn alle Kriterien belegt sind, Lint, Typprüfung und Tests durchlaufen und der Browser keine unerwarteten Fehler zeigt. Stand: 27.12.2026.

Geprüft wurde bisher gegen Nachbauten (`tests/mock-immich.ts`, `tests/mock-claude.ts`), nicht gegen den echten Immich-Server und nicht gegen die echte Claude-API. Kriterien, die das verlangen, sind offen.

| Meilenstein | Stand |
|---|---|
| M0 Grundgerüst und Login | fertig |
| M1 Immich | mit Nachbau belegt, Prüfung am Testalbum offen |
| M2 Druckeinstellungen | fertig |
| M3 Editor | fertig |
| M4 Text, Hintergründe, Effekte | fertig |
| M5 Druckexport | fertig |
| M6 Automatische Anordnung | mit Nachbau belegt, echter Claude-Lauf offen |
| M7 Gesamtabnahme | im Container mit Nachbauten belegt, Abschluss nach M1 und M6 |

## M0
- [x] `npm run dev` und `docker compose up` liefern eine funktionierende Anmeldung (`ablauf.spec.ts`, Chrome)
- [x] Der erste Nutzer wird Admin und legt weitere an; keine offene Registrierung (`1-konten-immich.spec.ts`)
- [x] Fremde Projekte ergeben 404 auf allen Projektrouten (`1-konten-immich.spec.ts`)

## M1
- [x] Ungültiger Key und fehlende Rechte ergeben je eine verständliche Meldung (Nachbau)
- [ ] Bildzahl des Testalbums stimmt mit Immich überein, auch über Seitengrenzen (Nachbau: 48 und 200 Fotos)
- [ ] Gesichtsrahmen liegen richtig, auch bei gedrehten Bildern; Personen, OCR, EXIF, Ort (Nachbau: ja)
- [ ] Semantische Suche; ohne ML ausgeblendet (Nachbau: v3.2 und v4, mit und ohne ML)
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
- [ ] Derselbe Ablauf mit echtem Immich und Claude
- [x] Sicherheitsdurchsicht: alle Routen verlangen Anmeldung und prüfen Besitz, Uploads werden am Inhalt erkannt und unter eigenem Namen abgelegt, Keys sind verschlüsselt. Bekannt: `npm audit` meldet 4 Einträge mit Stufe „high“ in Prismas Kommandozeilenwerkzeug (`effect`, `deepmerge-ts`). Es läuft nur bei Migrationen mit eigenen Dateien und verarbeitet keine Eingaben von Nutzern. Behoben erst mit dem Umstieg auf Prisma 8.
- [x] README deckt Installation, Rechte, Sicherung und Aktualisierung ab
