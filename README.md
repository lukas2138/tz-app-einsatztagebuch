# TZ-App Einsatztagebuch

Web-App zum Führen eines **Einsatztagebuchs (ETB)** nach der Vorlage „Einsatztagebuch 12/2000“ (A4 hoch) –
alles läuft im Browser, kein Login, kein Server, keine Cloud.

**Aufruf:** https://lukas2138.github.io/tz-app-einsatztagebuch/

## Funktionen

Die ausführliche Bedienungsanleitung steht in der App unter **„Anleitung“** (auf dem Handy „?“) (`anleitung.html`).
**Sie wird bei jeder Änderung der App mit angepasst** (siehe `CLAUDE.md`).

- **Kopf wie Vorlage**: Feld *Einsatz*; *Datum* oben rechts wird beim ersten Ausfüllen von *Einsatz*
  automatisch im Format `TTMMMJJ` gesetzt (z. B. `13DEZ26`). *Seite x von y* wird automatisch gezählt.
  Einsatz und Datum sind ab dem ersten Eintrag festgeschrieben.
- **Einsatzdaten** (alle freiwillig): Alarmierungsweg, Alarmierungszeitpunkt (`TThhmmMMMJJ`), Anforderer, Auftrag,
  Einsatzort, Ansprechpartner, Fernm.-Verb. Bis zum ersten Eintrag änderbar; beim ersten Eintragen automatisch als
  Lfd. Nr. 1 „EINSATZDATEN“ an den Anfang gesetzt (Issue #21, `src/einsatzdaten.ts`), danach nur per Korrektur.
- **Einträge**: *Lfd. Nr.* und *Datum / Uhrzeit* werden beim Eintragen automatisch vergeben –
  taktische Form `TThhmmMMMJJ` (z. B. `131534DEZ26`), Ortszeit des Geräts.
  Spalten *Darstellung der Ereignisse* und *Bemerkungen*.
- **Unveränderlich**: Eingetragenes kann weder geändert noch gelöscht werden.
  - **Ändern** (Eintrag auswählen → „Ändern“) erstellt einen **neuen Eintrag** mit dem Vermerk
    „KORREKTUR zu Lfd. Nr. n“. Die getätigten Korrekturen (neue/geänderte Wörter) stehen im Korrektureintrag fett (`src/vergleich.ts`). Der ursprüngliche Eintrag bleibt stehen; in seinen Bemerkungen wird
    „korrigiert durch Lfd. Nr. m“ angezeigt.
  - **Prüfkette**: Jeder Eintrag trägt eine SHA-256-Prüfsumme über die vorige Prüfsumme und seinen Inhalt.
    Wird gespeicherter Inhalt außerhalb der App verändert, zeigt die App ab welcher Lfd. Nr.
    Die Prüfsumme des letzten Eintrags steht in der Fußzeile der PDF.
- **Anlagen** (Datei oder Foto mit der Kamera) werden der Lfd. Nr. des Eintrags zugeordnet:
  `Anl. 4.1`, `Anl. 4.2` … Nachträglich über „Anlage nachreichen“ als neuer Eintrag mit Verweis.
  Große Fotos werden auf 2000 px verkleinert. Ablage lokal in IndexedDB.
- **Meldung übernehmen** aus der App „Meldung“ (`tz-app-meldung`, Allgemeiner Meldevordruck): Meldungs-PDF über
  „✉ Meldung übernehmen“ einlesen oder in der Meldungs-App „→ An ETB übergeben“ (gleiches Gerät, `postMessage`;
  ist das ETB schon in einem Tab offen, geht die Meldung dorthin – über `bruecke.html` und BroadcastChannel).
  Der Eintrag wird mit dem Text der Meldung vorbereitet, die PDF wird Anlage; eingetragen wird erst nach Prüfung.
- **Atemschutzüberwachung übernehmen** aus der App „Atemschutzüberwachung“ (`tz-app-atemschutzueberwachung`, Formblatt
  THW-DV 7): PDF über „⛑ Atemschutz übernehmen“ einlesen oder dort „→ An ETB übergeben“ (gleiches Gerät, `postMessage`
  über `#atemschutz-empfang` bzw. an einen offenen Tab über `bruecke.html`). Der Eintrag wird mit einer Zusammenfassung
  vorbereitet, die PDF wird Anlage.
- **Einsatzauftrag übernehmen** aus der App „Einsatzauftrag“ (`tz-app-einsatzauftrag`, Fb Fü 3): PDF über
  „➤ Einsatzauftrag übernehmen“ einlesen oder dort „→ An ETB übergeben“ (`#einsatzauftrag-empfang` bzw. offener Tab über
  `bruecke.html`). Der Eintrag wird mit Auftrag und Durchführung vorbereitet, die PDF wird Anlage.
  Gleiche Nr., gleicher Empfänger und gleiche Absendung schon vorhanden: Hinweis, auf Wunsch als „KORREKTUR zu Lfd. Nr. n“.
- **Erfassungsbogen übernehmen** von [erfassungsbogen.app](https://erfassungsbogen.app) (keine TZ-App, Issue #17): PDF über
  „⤓ Erfassungsbogen übernehmen“ einlesen. Der Eintrag „Eintreffen <Einheit> <Herkunft>, Stärke F/UF/H=Gesamt“ wird mit den
  Fahrzeugen (Typ, Funkrufname, Kennzeichen) vorbereitet, die vollständige PDF wird Anlage. Gelesen wird die eingebettete Datei
  `erfassungsbogen.json`. QR-Codes des Bogens (auch mehrteilige) erkennt „▦ QR-Code einlesen“ (Issue #19): gleicher Eintrag, Anlage ist der
  Bogen als `.json` im Format von erfassungsbogen.app. Entschlüsselt mit dem unveränderten Codec aus wattnpapa/eeb-format (`src/eeb/`, EUPL-1.2).
- **Meldekopf übernehmen** von [meldekopf.erfassungsbogen.app](https://meldekopf.erfassungsbogen.app) (keine TZ-App, Issue #23): Sammel-PDF über
  „⤓ Meldekopf übernehmen“ einlesen. Gelesen wird die eingebettete Datei `einsatz-sammlung.json` (Umschlag `eeb-einsatz`, Rückfall `einsatz.json`).
  Der Eintrag nennt den Einsatz, die anwesenden Einheiten mit Stärke und Fahrzeugen, ihre Summe und die abgerückten Einheiten; die Sammel-PDF wird Anlage.
- **Übergabe / Abschluss** mit Name, Funktion und **Unterschriftenfeld** (Finger, Stift, Maus).
  Ohne Unterschrift auf dem Bildschirm bleibt das Feld in der PDF frei zum Unterschreiben auf dem Ausdruck.
  Nach dem Abschluss sind keine weiteren Einträge möglich.
- **PDF** (Vektortext, A4) nach Vorlage, Zeilen wachsen mit dem Text, lange Einträge laufen auf der nächsten
  Seite weiter; optional mit angehängten Anlagen (Bilder je eine Seite, PDF-Anlagen mit allen Seiten).
  **Drucken** öffnet die PDF.
- **Weitergabe und Weiterführen auf einem anderen Gerät**
  - Link und QR-Code verweisen immer auf https://einsatztagebuch.tz-lehrte.de/ (`src/codec.ts`, `APP_ADRESSE`)
  - **Link** (`#e=…`): alle Einträge inkl. Unterschriften, ohne Anlagen
  - **QR-Code**: bei vielen Einträgen auf mehrere Codes verteilt (`#q=…`), ohne Unterschriftsbilder und Anlagen;
    als PNG oder als PDF zum Ausdrucken; Einlesen per Kamera oder Foto
  - **ETB-Datei** (`.etb.json`): **Hauptweg bei Anlagen** – vollständig mit Anlagen; auf dem Handy direkt „teilen“
    (AirDrop, Nearby Share, Messenger, E-Mail). Im Dialog „Link & QR-Code“ steht sie vorn, sobald das ETB Anlagen hat.
    Die Datei wird vorab vorbereitet (das Teilen-Menü muss direkt aus dem Klick kommen). Browser, die `.json` nicht teilen
    (u. a. Chrome), bekommen denselben Inhalt als `.etb.txt`; beide Endungen lassen sich einlesen.
  - Wurde per Link/QR-Code übernommen, zeigt die App „n Anlagen fehlen auf diesem Gerät“; über **„Anlagen nachladen“**
    werden sie aus einer ETB-Datei ergänzt (neue Einträge in der Datei werden mit übernommen).
  - Beim Einlesen eines bereits vorhandenen ETB werden nur die neuen Einträge ergänzt. Wurde dasselbe ETB auf
    zwei Geräten getrennt weitergeführt, wird die eingelesene Fassung als eigenes ETB abgelegt (nichts wird überschrieben).
- **Geräte verbinden**: „⇆ Geräte verbinden“ koppelt die Apps Meldung, Einsatzauftrag, Atemschutzüberwachung, Abstützungen, Lagekarte und Gefährdungsbeurteilung auf
  anderen Geräten über einen 6-stelligen Code (WebRTC über PeerJS, Internet nötig). Ohne Internet, im selben WLAN, geht die Kopplung per
  QR-Code, Datei oder Handscanner in beide Richtungen. Übergaben landen im **Posteingang** und werden
  dort einzeln übernommen. Montagepläne der App „Abstützungen“, Zwischenstände der App „Lagekarte“ und Beurteilungen der App „Gefährdungsbeurteilung“ lassen sich auch auf demselben Gerät übergeben.
- **Gefährdungsbeurteilung übernehmen** (Issue #25): PDFs der App „Gefährdungsbeurteilung“ über „⚠ Gefährdung übernehmen“ oder direkt per
  „→ An ETB übergeben“; Eintrag mit Gesamtbewertung, Gefahren mit hoch/mittel und Erfasser, die PDF als Anlage.
- **Handy als QR-Scanner für den PC**: Am PC „QR-Code einlesen → Handy als Scanner“ zeigt einen Kopplungs-Code
  (`#scanner=…`); das Handy öffnet die App im Scanner-Modus und schickt jeden gelesenen QR-Code über einen
  WebRTC-Datenkanal (Ende-zu-Ende verschlüsselt) an den PC. Verbindungsaufbau über den öffentlichen PeerJS-Dienst;
  auf einen eigenen PeerJS-Server umstellbar über die Build-Variable `VITE_PEER_SERVER` (z. B. `https://peer.tz-lehrte.de/`, siehe `src/fernscanner.ts`).
- **Darstellung hell/dunkel**: Standard „Automatisch“ (Systemeinstellung), umschaltbar auf Hell oder Dunkel (`src/thema.ts`)
- Mehrere ETB in der Liste, Entwurf eines Eintrags bleibt beim Neuladen erhalten, offline-fähig (PWA)

## Aufbau

TypeScript (strict) mit [Vite](https://vite.dev/), Tests mit Vitest. GitHub Actions baut bei jedem Push auf `main`
und veröffentlicht `dist/` auf GitHub Pages (`.github/workflows/pages.yml`).
In den Repository-Einstellungen muss unter *Settings → Pages → Source* „GitHub Actions“ gewählt sein.

| Pfad | Inhalt |
|---|---|
| `index.html`, `src/style.css` | Oberfläche (Design wie TZ-App Schadenkonten) |
| `anleitung.html` | Anleitung – bei jeder Änderung mitpflegen |
| `src/main.ts` | Bedienung |
| `src/einsatzdaten.ts` | Einsatzdaten (Felder, Prüfung der Zeitangabe, Text von Lfd. Nr. 1) |
| `src/etb.ts` | Fachlogik: Eintragen, Korrektur, Übergabe/Abschluss, Zusammenführen |
| `src/kette.ts` | Prüfkette (SHA-256) |
| `src/zeit.ts` | taktische Datum-Zeit-Gruppe |
| `src/layout.ts` | Seitenaufteilung mit den Koordinaten der Vorlage |
| `src/pdf.ts` | PDF mit pdf-lib, Anlagen anhängen |
| `src/codec.ts` | Link/QR-Kodierung (JSON → deflate → base64url), mehrteilige QR-Codes, ETB-Datei |
| `src/anlagen.ts` | Anlagen aufnehmen, ETB-Datei erzeugen/einlesen |
| `src/meldung.ts`, `src/atemschutz.ts`, `src/einsatzauftrag.ts`, `src/pdfdaten.ts` | Meldung, Atemschutzüberwachung bzw. Einsatzauftrag übernehmen (`pdfdaten.ts` gleichlautend in tz-app-meldung und tz-app-atemschutzueberwachung) |
| `bruecke.html`, `src/bruecke.ts`, `src/kanal.ts` | Meldung, Atemschutzüberwachung bzw. Einsatzauftrag an einen bereits geöffneten ETB-Tab zustellen |
| `src/unterschrift.ts` | Unterschriftenfeld |
| `src/fernscanner.ts` | Handy als QR-Scanner für den PC (PeerJS/WebRTC) |
| `src/kopplung.ts`, `src/empfang.ts`, `src/posteingang.ts` | Verbindung zu anderen Geräten, Dialog, Posteingang (eigene IndexedDB) |
| `src/offline.ts`, `src/codeaustausch.ts` | Kopplung ohne Internet: Code bauen/lesen, anzeigen und einlesen |
| `src/abstuetzung.ts` | Montagepläne aus der App „Abstützungen“ lesen |
| `src/erfassungsbogen-qr.ts`, `src/eeb/` | QR-Codes des Erfassungsbogens lesen (gleichlautend in tz-app-kraefteuebersicht; `src/eeb/` unverändert aus wattnpapa/eeb-format, EUPL-1.2) |
| `src/erfassungsbogen.ts`, `src/erfassungsbogen-etb.ts` | Erfassungsbogen von erfassungsbogen.app lesen (`erfassungsbogen.ts` gleichlautend in tz-app-kraefteuebersicht; Vokabulare aus wattnpapa/bos-vokabulare, EUPL-1.2) |
| `src/meldekopf.ts` | Sammel-PDF des Meldekopfs lesen (Auswahl der geltenden Fassung wie in wattnpapa/meldekopf, EUPL-1.2) |
| `src/lagekarte.ts` | Zwischenstände aus der App „Lagekarte“ lesen |
| `src/gefaehrdung.ts` | Beurteilungen aus der App „Gefährdungsbeurteilung“ lesen |
| `src/qr.ts`, `src/qrleser.ts` | QR-Code erzeugen (qrcode-generator) und lesen (jsQR) |
| `src/speicher.ts` | localStorage (ETB) und IndexedDB (Anlagen) |
| `test/` | Tests |

```bash
npm ci
npm run dev        # Entwicklungsserver
npm test           # Tests
npm run build      # Typprüfung + Tests + Build nach dist/
```

## Lizenzen

- `src/eeb/codec.ts`, `src/eeb/model.ts`: unverändert aus [wattnpapa/eeb-format](https://github.com/wattnpapa/eeb-format), Johannes Rudolph, EUPL-1.2 (`src/eeb/LICENSE`);
  Kurzformen der Vokabulare in `src/erfassungsbogen.ts` aus [wattnpapa/bos-vokabulare](https://github.com/wattnpapa/bos-vokabulare), EUPL-1.2
- pdf-lib: MIT · PeerJS: MIT · fflate: MIT · qrcode-generator (Kazuhiko Arase): MIT · jsQR (Cosmo Wolfe): Apache 2.0
- Layout nach der Vorlage „Einsatztagebuch 12/2000“; oben rechts nur der Schriftzug, ohne Bildzeichen
