// PDF nach der Vorlage „Einsatztagebuch“ (A4 hoch) mit pdf-lib – Vektortext, durchsuchbar.
// Optional werden Anlagen angehängt: Bilder je eine Seite, PDF-Anlagen mit allen Seiten.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { anlagenNr } from './etb';
import { MIN_ZEILE, RAND, SCHRIFT, SEITE, SPALTEN, TABELLE, ZEILENABSTAND, seitenAufteilen, type Baustein, type Messen, type Schnitt, type Seite } from './layout';
import { anlageHolen } from './speicher';
import type { Etb, Unterschrift } from './typen';
import { datumTaktisch, taktisch } from './zeit';

const SCHWARZ = rgb(0, 0, 0);
const GRAU = rgb(0.8, 0.8, 0.8);
const BLAU = rgb(0, 0, 1);
const WEISS = rgb(1, 1, 1);
const DUNKELGRAU = rgb(0.35, 0.35, 0.35);
const ENTWERTET = rgb(0.82, 0.82, 0.82);

interface Schriften {
  n: PDFFont;
  b: PDFFont;
  i: PDFFont;
  /** von der Schrift darstellbare Zeichen (WinAnsi) */
  zeichen: Set<number>;
}

async function schriftenEinbetten(doc: PDFDocument): Promise<Schriften> {
  const [n, b, i] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    doc.embedFont(StandardFonts.HelveticaOblique),
  ]);
  return { n, b, i, zeichen: new Set(n.getCharacterSet()) };
}

const ERSATZ: Record<string, string> = { '→': '->', '←': '<-', '⇒': '=>', '≥': '>=', '≤': '<=', '✓': 'v', '…': '...', '\t': '  ' };

/** Ersetzt Zeichen, die die PDF-Standardschrift nicht kennt (z. B. Emojis). */
function bereinigen(s: Schriften, text: string): string {
  let aus = '';
  for (const z of text.normalize('NFC')) {
    const cp = z.codePointAt(0) ?? 63;
    if (s.zeichen.has(cp)) aus += z;
    else aus += ERSATZ[z] ?? (cp < 32 ? '' : '?');
  }
  return aus;
}

function messer(s: Schriften): Messen {
  return (text: string, groesse: number, schnitt: Schnitt) => s[schnitt].widthOfTextAtSize(bereinigen(s, text), groesse);
}

let messDoc: Promise<Schriften> | null = null;

/** Seitenaufteilung für die Anzeige in der App (gleiche Rechnung wie in der PDF). */
export async function seitenBerechnen(etb: Etb): Promise<Seite[]> {
  messDoc ??= PDFDocument.create().then(schriftenEinbetten);
  return seitenAufteilen(etb, messer(await messDoc));
}

// ---------- Zeichnen (y von oben) ----------

class Zeichner {
  constructor(
    readonly page: PDFPage,
    readonly s: Schriften
  ) {}

  text(t: string, x: number, yGrundlinie: number, groesse: number, schnitt: Schnitt = 'n', farbe = SCHWARZ): void {
    const bereinigt = bereinigen(this.s, t);
    if (!bereinigt) return;
    this.page.drawText(bereinigt, { x, y: SEITE.h - yGrundlinie, size: groesse, font: this.s[schnitt], color: farbe });
  }

  textMitte(t: string, xl: number, xr: number, yGrundlinie: number, groesse: number, schnitt: Schnitt = 'n', farbe = SCHWARZ): void {
    const w = this.s[schnitt].widthOfTextAtSize(bereinigen(this.s, t), groesse);
    this.text(t, (xl + xr - w) / 2, yGrundlinie, groesse, schnitt, farbe);
  }

  textRechts(t: string, xr: number, yGrundlinie: number, groesse: number, schnitt: Schnitt = 'n'): void {
    const w = this.s[schnitt].widthOfTextAtSize(bereinigen(this.s, t), groesse);
    this.text(t, xr - w, yGrundlinie, groesse, schnitt);
  }

  rechteck(x: number, y: number, b: number, h: number, fuellung?: ReturnType<typeof rgb>, rahmen = 0.75): void {
    this.page.drawRectangle({
      x,
      y: SEITE.h - y - h,
      width: b,
      height: h,
      ...(fuellung ? { color: fuellung } : {}),
      ...(rahmen ? { borderColor: SCHWARZ, borderWidth: rahmen } : {}),
    });
  }

  linie(x1: number, y1: number, x2: number, y2: number, staerke = 0.75, farbe = SCHWARZ): void {
    this.page.drawLine({ start: { x: x1, y: SEITE.h - y1 }, end: { x: x2, y: SEITE.h - y2 }, thickness: staerke, color: farbe });
  }

  bild(img: PDFImage, x: number, y: number, b: number, h: number): void {
    this.page.drawImage(img, { x, y: SEITE.h - y - h, width: b, height: h });
  }
}

function kopf(z: Zeichner, etb: Etb, seite: number, seiten: number): void {
  // Titelbalken
  z.rechteck(64, 42, 337, 28, BLAU, 1);
  z.textMitte('Einsatztagebuch', 64, 401, 61, 14, 'b', WEISS);
  // Organisation oben rechts (Schriftzug wie in der Vorlage, ohne Bildzeichen)
  z.textRechts('Technisches', 545, 54, 11, 'b');
  z.textRechts('Hilfswerk', 545, 67, 11, 'b');

  // Kopftabelle: Einsatz | Datum / Seite
  const o = 83;
  const zh = 14.5;
  z.rechteck(64, o, 63, 2 * zh, GRAU);
  z.rechteck(127, o, 256, 2 * zh);
  z.rechteck(383, o, 42, zh, GRAU);
  z.rechteck(383, o + zh, 42, zh, GRAU);
  z.rechteck(425, o, 120, zh);
  z.rechteck(425, o + zh, 120, zh);
  z.text('Einsatz:', 67, o + zh + 3, 8, 'b');
  z.text('Datum:', 386, o + 10, 8, 'b');
  z.text('Seite:', 386, o + zh + 10, 8, 'b');
  z.text(etb.beginn ? datumTaktisch(etb.beginn) : '', 429, o + 10.5, 9, 'b');
  z.text(`${seite}   von: ${seiten}`, 429, o + zh + 10, 8);

  // Einsatz: bis zu zwei Zeilen, notfalls kleiner
  const messen: Messen = (t, g, s) => z.s[s].widthOfTextAtSize(bereinigen(z.s, t), g);
  let groesse = 9;
  let zeilen: string[] = [];
  for (; groesse >= 6; groesse -= 0.5) {
    zeilen = umbrechenEinfach(etb.einsatz, 248, messen, groesse);
    if (zeilen.length <= 2) break;
  }
  if (zeilen.length > 2) zeilen = [zeilen[0] ?? '', (zeilen[1] ?? '') + ' …'];
  if (zeilen.length === 1) z.text(zeilen[0] ?? '', 131, o + zh + 3, groesse, 'b');
  else zeilen.slice(0, 2).forEach((t, i) => z.text(t, 131, o + 11 + i * (groesse + 2), groesse, 'b'));

  // Tabellenkopf
  const ko = TABELLE.kopfOben;
  const kh = TABELLE.kopfUnten - ko;
  const titel = ['Lfd. Nr', 'Datum / Uhrzeit', 'Darstellung der Ereignisse', 'Bemerkungen'];
  for (let i = 0; i < 4; i++) {
    const xl = SPALTEN[i] as number;
    const xr = SPALTEN[i + 1] as number;
    z.rechteck(xl, ko, xr - xl, kh, GRAU);
    z.textMitte(titel[i] ?? '', xl, xr, ko + kh / 2 + 3, 8, 'b');
  }
}

function umbrechenEinfach(text: string, breite: number, messen: Messen, groesse: number): string[] {
  const woerter = text.replace(/\s+/g, ' ').trim().split(' ');
  const aus: string[] = [];
  let zeile = '';
  for (const w of woerter) {
    const probe = zeile ? zeile + ' ' + w : w;
    if (messen(probe, groesse, 'b') <= breite || !zeile) zeile = probe;
    else {
      aus.push(zeile);
      zeile = w;
    }
  }
  if (zeile) aus.push(zeile);
  return aus;
}

function fuss(z: Zeichner, etb: Etb, stand: Date): void {
  z.text('Einsatztagebuch', 71, 780, 7);
  const letzte = etb.eintraege.at(-1);
  const teile = [`TZ-App Einsatztagebuch · Stand ${taktisch(stand)}`];
  if (letzte) teile.push(`Einträge 1–${letzte.nr} · Prüfsumme ${letzte.h.slice(0, 12)}`);
  z.text(teile.join(' · '), 71, 789, 6.5, 'n', DUNKELGRAU);
}

async function unterschriftZeichnen(z: Zeichner, doc: PDFDocument, sig: Unterschrift, x: number, y: number): Promise<void> {
  z.text(sig.rolle + ':', x, y + 8, 7.5, 'b');
  if (sig.bild) {
    try {
      const img = await doc.embedPng(sig.bild);
      const f = Math.min(150 / img.width, 28 / img.height);
      z.bild(img, x + 6, y + 11, img.width * f, img.height * f);
    } catch {
      /* Bild unlesbar → Feld bleibt leer zum Unterschreiben */
    }
  }
  z.linie(x, y + 40, x + 170, y + 40, 0.5);
  z.text(sig.name + (sig.funktion ? ` (${sig.funktion})` : ''), x, y + 48, 8);
  z.text('Unterschrift', x + 172, y + 40, 6, 'n', DUNKELGRAU);
}

async function zelle(z: Zeichner, doc: PDFDocument, b: Baustein[], x: number, y: number): Promise<void> {
  let yy = y + RAND;
  for (const t of b) {
    if (t.art === 'text' && t.teile) {
      let xx = x + RAND;
      for (const [text, sch] of t.teile) {
        z.text(text, xx, yy + SCHRIFT, SCHRIFT, sch);
        xx += z.s[sch].widthOfTextAtSize(bereinigen(z.s, text), SCHRIFT);
      }
    } else if (t.art === 'text') z.text(t.text, x + RAND, yy + SCHRIFT, SCHRIFT, t.schnitt);
    else await unterschriftZeichnen(z, doc, t.sig, x + RAND, yy + 2);
    yy += t.h;
  }
}

/** Datum/Uhrzeit TThhmmMMMJJ zentriert, die Uhrzeit hhmm fett */
function zeitZeichnen(z: Zeichner, iso: string, xl: number, xr: number, yGrundlinie: number): void {
  const t = taktisch(iso);
  const teile: [string, Schnitt][] = [
    [t.slice(0, 2), 'n'],
    [t.slice(2, 6), 'b'],
    [t.slice(6), 'n'],
  ];
  const breite = teile.reduce((w, [x, sch]) => w + z.s[sch].widthOfTextAtSize(x, SCHRIFT), 0);
  let x = (xl + xr - breite) / 2;
  for (const [text, sch] of teile) {
    z.text(text, x, yGrundlinie, SCHRIFT, sch);
    x += z.s[sch].widthOfTextAtSize(text, SCHRIFT);
  }
}

/** Nicht mehr beschreibbaren Rest der Tabelle grau ausfüllen und mit Z-Linie entwerten. */
function entwerten(z: Zeichner, y: number, text: string): void {
  const [x0, , , , x4] = SPALTEN;
  const h = TABELLE.unten - y;
  z.rechteck(x0, y, x4 - x0, h, ENTWERTET, 0);
  z.linie(x0, y, x4, y, 0.75);
  z.linie(x4, y, x0, TABELLE.unten, 1.5);
  if (h >= 16) {
    const groesse = 8.5;
    const w = z.s.b.widthOfTextAtSize(bereinigen(z.s, text), groesse) + 12;
    const ym = y + h / 2;
    z.rechteck((x0 + x4 - w) / 2, ym - 7.5, w, 15, WEISS, 0.5);
    z.textMitte(text, x0, x4, ym + 3, groesse, 'b', DUNKELGRAU);
  }
}

async function tabelle(z: Zeichner, doc: PDFDocument, seite: Seite, nr: number, gesamt: number): Promise<void> {
  const [x0, x1, x2, x3, x4] = SPALTEN;
  let y: number = TABELLE.kopfUnten;
  for (const r of seite.zeilen) {
    const e = r.eintrag;
    z.textMitte(String(e.nr), x0, x1, r.y + RAND + SCHRIFT, SCHRIFT, 'b');
    if (r.fortsetzung) z.textMitte('(Forts.)', x0, x1, r.y + RAND + SCHRIFT + ZEILENABSTAND, 7, 'i');
    zeitZeichnen(z, e.zeit, x1, x2, r.y + RAND + SCHRIFT);
    await zelle(z, doc, r.darstellung, x2, r.y);
    await zelle(z, doc, r.bemerkungen, x3, r.y);
    y = r.y + r.h;
    if (TABELLE.unten - y > 0.5) z.linie(x0, y, x4, y);
  }
  const spaltenBis = seite.entwertetAb ?? TABELLE.unten;
  if (seite.entwertetAb === undefined) {
    // offenes ETB: leere Zeilen wie im Vordruck bis zum Tabellenende, gleichmäßig verteilt
    const rest = TABELLE.unten - y;
    const leer = Math.round(rest / MIN_ZEILE);
    for (let i = 1; i < leer; i++) z.linie(x0, y + (rest / leer) * i, x4, y + (rest / leer) * i);
  } else {
    entwerten(z, seite.entwertetAb, nr < gesamt ? `Fortsetzung auf Seite ${nr + 1}` : 'Ende des Einsatztagebuchs – keine weiteren Eintragungen');
  }
  // Rahmen und Spaltenlinien
  z.rechteck(x0, TABELLE.kopfUnten, x4 - x0, TABELLE.unten - TABELLE.kopfUnten, undefined, 0.75);
  for (const x of [x1, x2, x3]) z.linie(x, TABELLE.kopfUnten, x, spaltenBis);
}

// ---------- Anlagen ----------

async function bildEinbetten(doc: PDFDocument, blob: Blob): Promise<PDFImage | null> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    if (blob.type === 'image/jpeg') return await doc.embedJpg(bytes);
    if (blob.type === 'image/png') return await doc.embedPng(bytes);
  } catch {
    /* weiter mit Umwandlung */
  }
  // andere Formate (WebP, GIF, …) über eine Leinwand in JPEG umwandeln
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const jpg = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    return jpg ? await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

function anlagenKopf(z: Zeichner, titel: string, etb: Etb): void {
  z.rechteck(28, 14, SEITE.b - 56, 16, WEISS, 0.5);
  z.text(titel, 32, 25.5, 8.5, 'b');
  z.textRechts(etb.einsatz.slice(0, 60), SEITE.b - 32, 25.5, 7.5, 'n');
}

export interface AnlagenStand {
  angehaengt: number;
  fehlend: string[];
}

async function anlagenAnhaengen(doc: PDFDocument, s: Schriften, etb: Etb): Promise<AnlagenStand> {
  const stand: AnlagenStand = { angehaengt: 0, fehlend: [] };
  for (const e of etb.eintraege) {
    for (const [i, a] of e.anlagen.entries()) {
      const titel = `${anlagenNr(e.nr, i)} zu Lfd. Nr. ${e.nr} – ${a.name}`;
      const blob = await anlageHolen(a.h);
      if (!blob) {
        stand.fehlend.push(`${anlagenNr(e.nr, i)} (${a.name}) – auf diesem Gerät nicht vorhanden`);
        continue;
      }
      if (a.typ === 'application/pdf') {
        try {
          const quelle = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()), { ignoreEncryption: true });
          const kopien = await doc.copyPages(quelle, quelle.getPageIndices());
          kopien.forEach((p, n) => {
            doc.addPage(p);
            const { width, height } = p.getSize();
            p.drawRectangle({ x: 20, y: height - 22, width: Math.min(width - 40, 420), height: 14, color: WEISS, borderColor: SCHWARZ, borderWidth: 0.5 });
            p.drawText(bereinigen(s, `${titel} (Seite ${n + 1}/${kopien.length})`).slice(0, 110), {
              x: 24,
              y: height - 18,
              size: 7.5,
              font: s.b,
            });
          });
          stand.angehaengt++;
        } catch {
          stand.fehlend.push(`${anlagenNr(e.nr, i)} (${a.name}) – PDF konnte nicht gelesen werden`);
        }
        continue;
      }
      if (a.typ.startsWith('image/')) {
        const img = await bildEinbetten(doc, blob);
        if (img) {
          const z = new Zeichner(doc.addPage([SEITE.b, SEITE.h]), s);
          anlagenKopf(z, titel, etb);
          const rand = 28;
          const oben = 40;
          const f = Math.min((SEITE.b - 2 * rand) / img.width, (SEITE.h - oben - rand) / img.height);
          z.bild(img, (SEITE.b - img.width * f) / 2, oben, img.width * f, img.height * f);
          stand.angehaengt++;
          continue;
        }
      }
      stand.fehlend.push(`${anlagenNr(e.nr, i)} (${a.name}) – Dateityp kann nicht in die PDF übernommen werden`);
    }
  }
  return stand;
}

export interface PdfErgebnis {
  bytes: Uint8Array;
  seiten: number;
  anlagen: AnlagenStand;
}

export async function pdfErzeugen(etb: Etb, { mitAnlagen = true } = {}): Promise<PdfErgebnis> {
  const doc = await PDFDocument.create();
  const s = await schriftenEinbetten(doc);
  const seiten = seitenAufteilen(etb, messer(s));
  const stand = new Date();
  for (const [i, seite] of seiten.entries()) {
    const z = new Zeichner(doc.addPage([SEITE.b, SEITE.h]), s);
    kopf(z, etb, i + 1, seiten.length);
    await tabelle(z, doc, seite, i + 1, seiten.length);
    fuss(z, etb, stand);
  }
  const anlagen = mitAnlagen ? await anlagenAnhaengen(doc, s, etb) : { angehaengt: 0, fehlend: [] };
  doc.setTitle(`Einsatztagebuch – ${etb.einsatz}`);
  doc.setCreator('TZ-App Einsatztagebuch');
  doc.setProducer('TZ-App Einsatztagebuch (pdf-lib)');
  doc.setCreationDate(stand);
  return { bytes: await doc.save(), seiten: seiten.length, anlagen };
}

export function dateiName(etb: Etb, endung: string): string {
  const teil = etb.einsatz
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} ._-]+/gu, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40);
  return ['ETB', etb.beginn ? datumTaktisch(etb.beginn) : '', teil].filter(Boolean).join('_') + endung;
}
