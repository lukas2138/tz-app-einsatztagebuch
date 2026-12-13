// Seitenaufteilung des Einsatztagebuchs nach der Vorlage „Einsatztagebuch 12/2000“ (A4 hoch).
// Alle Maße in pt (1/72 Zoll), y von oben gemessen. Die Koordinaten sind der Vorlage entnommen.
// Die Aufteilung wird für die PDF und für die Seitenzählung in der App gleich berechnet.

import { anlagenNr, verweise } from './etb';
import type { Eintrag, Etb, Unterschrift } from './typen';

export const SEITE = { b: 595.28, h: 841.89 };

/** Spaltengrenzen der Tabelle: Lfd. Nr | Datum / Uhrzeit | Darstellung der Ereignisse | Bemerkungen */
export const SPALTEN = [64, 106, 191, 425, 545] as const;
export const TABELLE = { kopfOben: 124.5, kopfUnten: 147, unten: 739 };
/** Zeilenhöhe der Vorlage (9 Zeilen je Seite) – Mindesthöhe eines Eintrags */
export const MIN_ZEILE = (TABELLE.unten - TABELLE.kopfUnten) / 9;
export const RAND = 4;
export const SCHRIFT = 9;
export const ZEILENABSTAND = 11;
export const UNTERSCHRIFT_H = 54;

export type Schnitt = 'n' | 'b' | 'i';

/** Textbreite in pt – wird von der PDF-Schrift geliefert */
export type Messen = (text: string, groesse: number, schnitt: Schnitt) => number;

export type Baustein =
  | { art: 'text'; text: string; schnitt: Schnitt; h: number }
  | { art: 'sig'; sig: Unterschrift; h: number };

export interface Zeile {
  eintrag: Eintrag;
  /** Fortsetzung eines Eintrags von der vorigen Seite */
  fortsetzung: boolean;
  y: number;
  h: number;
  darstellung: Baustein[];
  bemerkungen: Baustein[];
}

export interface Seite {
  zeilen: Zeile[];
}

/** Bricht Text auf die Breite um; harte Zeilenumbrüche bleiben erhalten, überlange Wörter werden geteilt. */
export function umbrechen(text: string, breite: number, messen: Messen, groesse = SCHRIFT, schnitt: Schnitt = 'n'): string[] {
  const aus: string[] = [];
  for (const absatz of text.split(/\r?\n/)) {
    const woerter = absatz.split(/ +/).filter((w, i) => w || i === 0);
    let zeile = '';
    for (let w of woerter) {
      while (messen(w, groesse, schnitt) > breite && w.length > 1) {
        // Wort passt allein nicht in die Zeile → zeichenweise teilen
        if (zeile) {
          aus.push(zeile);
          zeile = '';
        }
        let n = w.length - 1;
        while (n > 1 && messen(w.slice(0, n), groesse, schnitt) > breite) n--;
        aus.push(w.slice(0, n));
        w = w.slice(n);
      }
      const probe = zeile ? zeile + ' ' + w : w;
      if (messen(probe, groesse, schnitt) <= breite || !zeile) zeile = probe;
      else {
        aus.push(zeile);
        zeile = w;
      }
    }
    aus.push(zeile);
  }
  return aus;
}

const breiteDarstellung = SPALTEN[3] - SPALTEN[2] - 2 * RAND;
const breiteBemerkung = SPALTEN[4] - SPALTEN[3] - 2 * RAND;

function textBausteine(text: string, breite: number, messen: Messen, schnitt: Schnitt): Baustein[] {
  if (!text.trim()) return [];
  return umbrechen(text, breite, messen, SCHRIFT, schnitt).map((t) => ({ art: 'text', text: t, schnitt, h: ZEILENABSTAND }));
}

export const VERMERK: Record<Eintrag['art'], (e: Eintrag) => string> = {
  eintrag: () => '',
  korrektur: (e) => `KORREKTUR zu Lfd. Nr. ${e.bezug ?? '?'}`,
  anlage: (e) => `ANLAGE nachgereicht zu Lfd. Nr. ${e.bezug ?? '?'}`,
  uebergabe: () => 'ÜBERGABE des Einsatztagebuchs',
  abschluss: () => 'ABSCHLUSS des Einsatztagebuchs',
};

/** Hinweise in „Bemerkungen“, die sich aus späteren Einträgen ergeben (der Eintrag selbst bleibt unverändert). */
export function hinweise(etb: Etb): Map<number, string[]> {
  const m = new Map<number, string[]>();
  const add = (nr: number, t: string): void => {
    m.set(nr, [...(m.get(nr) ?? []), t]);
  };
  for (const [nr, durch] of verweise(etb, 'korrektur')) add(nr, `korrigiert durch Lfd. Nr. ${durch.join(', ')}`);
  for (const [nr, durch] of verweise(etb, 'anlage')) add(nr, `Anlage nachgereicht: Lfd. Nr. ${durch.join(', ')}`);
  return m;
}

export function bausteine(e: Eintrag, hinweisListe: string[], messen: Messen): { darstellung: Baustein[]; bemerkungen: Baustein[] } {
  const darstellung = [
    ...textBausteine(VERMERK[e.art](e), breiteDarstellung, messen, 'b'),
    ...textBausteine(e.text, breiteDarstellung, messen, 'n'),
    ...e.sig.map((sig): Baustein => ({ art: 'sig', sig, h: UNTERSCHRIFT_H })),
  ];
  const bemerkungen = [
    ...textBausteine(e.bem, breiteBemerkung, messen, 'n'),
    ...e.anlagen.flatMap((a, i) => textBausteine(`${anlagenNr(e.nr, i)}: ${a.name}`, breiteBemerkung, messen, 'n')),
    ...hinweisListe.flatMap((t) => textBausteine(t, breiteBemerkung, messen, 'i')),
  ];
  return { darstellung, bemerkungen };
}

const summe = (b: Baustein[]): number => b.reduce((s, x) => s + x.h, 0);

/** Nimmt so viele Bausteine, wie in die Höhe passen. */
function abschneiden(b: Baustein[], hoehe: number): [Baustein[], Baustein[]] {
  let h = 0;
  let i = 0;
  while (i < b.length && h + (b[i]?.h ?? 0) <= hoehe) h += b[i++]?.h ?? 0;
  return [b.slice(0, i), b.slice(i)];
}

/** Verteilt alle Einträge auf Seiten. Es gibt immer mindestens eine Seite. */
export function seitenAufteilen(etb: Etb, messen: Messen): Seite[] {
  const hw = hinweise(etb);
  const seiten: Seite[] = [{ zeilen: [] }];
  let seite = seiten[0] as Seite;
  let y: number = TABELLE.kopfUnten;
  const neueSeite = (): void => {
    seite = { zeilen: [] };
    seiten.push(seite);
    y = TABELLE.kopfUnten;
  };
  const voll = TABELLE.unten - TABELLE.kopfUnten;

  for (const e of etb.eintraege) {
    let { darstellung, bemerkungen } = bausteine(e, hw.get(e.nr) ?? [], messen);
    let fortsetzung = false;
    for (;;) {
      const noetig = Math.max(summe(darstellung), summe(bemerkungen), ZEILENABSTAND) + 2 * RAND;
      const h = Math.max(MIN_ZEILE, noetig);
      const frei = TABELLE.unten - y;
      if (h <= frei) {
        seite.zeilen.push({ eintrag: e, fortsetzung, y, h, darstellung, bemerkungen });
        y += h;
        break;
      }
      if (h <= voll || frei < 3 * ZEILENABSTAND + 2 * RAND) {
        // passt auf eine leere Seite bzw. hier ist kaum noch Platz → neue Seite
        if (seite.zeilen.length) {
          neueSeite();
          continue;
        }
      }
      // zu lang für eine ganze Seite → bis zum Seitenende füllen, Rest auf der nächsten Seite
      const [d1, d2] = abschneiden(darstellung, frei - 2 * RAND);
      const [b1, b2] = abschneiden(bemerkungen, frei - 2 * RAND);
      seite.zeilen.push({ eintrag: e, fortsetzung, y, h: frei, darstellung: d1, bemerkungen: b1 });
      darstellung = d2;
      bemerkungen = b2;
      fortsetzung = true;
      neueSeite();
      if (!darstellung.length && !bemerkungen.length) break;
    }
  }
  // letzte leere Seite durch genau passenden Abschluss vermeiden
  if (seiten.length > 1 && !seite.zeilen.length) seiten.pop();
  return seiten;
}

/** Lfd. Nr. → Seite (1-basiert), auf der der Eintrag beginnt */
export function seiteJeEintrag(seiten: Seite[]): Map<number, number> {
  const m = new Map<number, number>();
  seiten.forEach((s, i) => s.zeilen.forEach((z) => !z.fortsetzung && m.set(z.eintrag.nr, i + 1)));
  return m;
}
