# Regeln für Änderungen an tz-app-einsatztagebuch

## Anleitung immer mitpflegen (verbindlich, Issue #6)

`anleitung.html` beschreibt die Nutzung und alle Möglichkeiten der App. **Bei jeder Änderung** an Funktionen,
Bedienung, Knopf- oder Feldbeschriftungen, Formaten, PDF-Ausgabe, Weitergabe/Einlesen, Grenzen (Größen, Dateitypen)
oder Verhalten **wird `anleitung.html` im selben Commit angepasst**. Die Anleitung darf nie etwas beschreiben, das es
nicht (mehr) gibt, und muss jede neue Funktion enthalten. Danach `README.md` auf Stimmigkeit prüfen.

Ausnahme: rein interne Änderungen ohne sichtbare Auswirkung (Refactoring, Tests, Build).

## Weitere Arbeitsweise

- Vom Nutzer im Chat genannte Issues als GitHub-Issue im Repo anlegen und mit `Fixes #n` im Commit schließen.
- Sprache in Oberfläche, Anleitung, Commits und Issues: Deutsch.
- `npm run build` (Typprüfung + Tests + Build) muss vor dem Push durchlaufen.
- Link und QR-Code verwenden die feste Adresse `https://einsatztagebuch.tz-lehrte.de/` (`src/codec.ts`, `APP_ADRESSE`).
- Grundsätze der App: Einträge sind unveränderlich (Korrekturen nur als neue Einträge), Daten bleiben lokal,
  PDF nach Vorlage „Einsatztagebuch 12/2000“ ohne beschreibbaren Leerraum.
- Schnittstelle zur App Meldung (`tz-app-meldung`, Issue #9): Meldungs-PDFs tragen die Datei `tz-meldung.json`.
  Direkte Übergabe per `postMessage` über `#meldung-empfang`.
- Schnittstelle zur App Atemschutzüberwachung (`tz-app-atemschutzueberwachung`, Issue #10): PDFs tragen die Datei
  `tz-atemschutz.json` (gelesen in `src/atemschutz.ts`). Direkte Übergabe per `postMessage` über `#atemschutz-empfang`.
- Schnittstelle zur App Einsatzauftrag (`tz-app-einsatzauftrag`, Issue #12): PDFs tragen die Daten im Metadaten-Eintrag
  „Keywords“ (`einsatzauftrag:v1:…`, gelesen in `src/einsatzauftrag.ts`). Direkte Übergabe per `postMessage` über
  `#einsatzauftrag-empfang`.
- An bereits geöffnete Tabs gehen alle über `bruecke.html` (iframe in der jeweiligen App) und BroadcastChannel
  `tz-etb-meldung` (Issue #11): Nachricht `tz-meldung`, `tz-atemschutz` bzw. `tz-einsatzauftrag` { pdf }.
- Schnittstelle zur App Abstützungen (`tz-app-abstuetzen`, Issue #14): PDFs tragen `tz-abstuetzung.json` (gelesen in
  `src/abstuetzung.ts`). Direkte Übergabe über `#abstuetzung-empfang`, Nachricht `tz-abstuetzung`.
- Schnittstelle zur App Lagekarte (`tz-app-lagekarte`, Issue #16): PDFs tragen `tz-lagekarte.json` (gelesen in `src/lagekarte.ts`). Direkte Übergabe
  über `#lagekarte-empfang`, Nachricht `tz-lagekarte`. `lagekarte` steht in `APP_NAME` (`src/kopplung.ts`) an fünfter Stelle; die vier anderen Apps
  senden nur ihre eigene Kennung und kommen ohne diesen Eintrag aus.
- Schnittstelle zur App Gefährdungsbeurteilung (`tz-app-gefaehrdungsbeurteilung`, Issue #25): PDFs tragen `tz-gefaehrdung.json` (gelesen in
  `src/gefaehrdung.ts`; jede Gefahr bringt ihren Namen mit, eine eigene Gefahrenliste gibt es hier nicht). Direkte Übergabe über `#gefaehrdung-empfang`,
  Nachricht `tz-gefaehrdung`. `gefaehrdung` steht in `APP_NAME` (`src/kopplung.ts`) an sechster Stelle; `src/kopplung.ts` ist mit tz-app-gefaehrdungsbeurteilung
  gleichlautend, die anderen Apps kommen ohne diesen Eintrag aus.
- Verbundene Geräte (Issue #14): `src/kopplung.ts` (Technik, samt `test/kopplung.test.ts` gleichlautend in allen fünf Apps –
  Änderungen überall nachziehen), `src/empfang.ts` (Dialog „Geräte verbinden“), `src/posteingang.ts` (Ablage). Eine Übergabe wird
  erst bestätigt, wenn sie im Posteingang gespeichert ist. `VITE_PEER_SERVER` muss in allen Apps gleich sein.
- Kopplung ohne Internet (Issue #15): `src/offline.ts` (Code und Leitung), `src/codeaustausch.ts` (QR-Code, Datei, Kamera, Handscanner),
  `src/qrleser.ts` und `test/offline.test.ts`, gleichlautend in allen fünf Apps. Ändert sich der Aufbau des Codes, die Ziffer im
  Kennzeichen (`TKA1`/`TKB1`) erhöhen. `public/sw.js` ist bis auf den Namen des Zwischenspeichers in allen fünf gleich.
- `src/pdfdaten.ts` gibt es gleichlautend in tz-app-einsatztagebuch, tz-app-meldung, tz-app-atemschutzueberwachung und tz-app-abstuetzen.
- Erfassungsbogen von erfassungsbogen.app (Issue #17, keine TZ-App): PDFs tragen `erfassungsbogen.json` (Datenmodell github.com/wattnpapa/eeb-format).
  `src/erfassungsbogen.ts` ist gleichlautend in tz-app-kraefteuebersicht; die Vokabular-Tabellen darin stammen aus wattnpapa/bos-vokabulare (EUPL-1.2,
  Herkunftsvermerk im Dateikopf nicht entfernen). Neue Einheits- oder Fahrzeugtypen dort in beiden Apps nachziehen. Nur Einlesen, keine direkte Übergabe.
- QR-Codes des Erfassungsbogens (Issue #19): `src/erfassungsbogen-qr.ts` (gleichlautend in tz-app-kraefteuebersicht) mit dem Codec aus `src/eeb/`
  (unverändert aus wattnpapa/eeb-format, Stand in `src/eeb/HERKUNFT.md`, nie von Hand ändern). Vom Nutzer entschieden (Variante A): Anlage ist der
  Bogen als `.json` im Format von erfassungsbogen.app, keine selbst erzeugte PDF.
- Meldekopf von meldekopf.erfassungsbogen.app (Issue #23, keine TZ-App): Sammel-PDFs tragen `einsatz-sammlung.json` (Umschlag `eeb-einsatz`) und
  `einsatz.json` (Bögen). Gelesen in `src/meldekopf.ts` mit `bogenLesen` aus `src/erfassungsbogen.ts`. Nur Einlesen, keine direkte Übergabe.
