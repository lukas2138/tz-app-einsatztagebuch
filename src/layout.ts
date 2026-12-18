// Seitenaufteilung des Einsatztagebuchs nach der Vorlage „Einsatztagebuch 12/2000“ (A4 hoch).
// Alle Maße in pt (1/72 Zoll), y von oben gemessen. Die Koordinaten sind der Vorlage entnommen.
// Die Aufteilung wird für die PDF und für die Seitenzählung in der App gleich berechnet.

import { abgeschlossen, anlagenNr, verweise } from './etb';
import { istTaktischeZeit, zeileTeilen } from './einsatzdaten';
import { aenderungenMarkieren, type Stueck } from './vergleich';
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
  | { art: 'text'; text: string; schnitt: Schnitt; h: number; /** gemischte Schnitte in einer Zeile (Einsatzdaten) */ teile?: [string, Schnitt][] }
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
  /**
   * Ab dieser Höhe ist der Rest der Tabelle entwertet (grau, Z-Linie): Restplatz vor einem
   * Seitenwechsel bzw. alle leeren Zeilen nach dem Abschluss – dort darf nichts mehr eingetragen werden.
   */
  entwertetAb?: number;
}

/** Restplatz unterhalb dieser Höhe gilt als nicht beschreibbar und wird ohne Entwertung dem letzten Eintrag zugeschlagen */
const SCHLITZ = 1;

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
  einsatzdaten: () => 'EINSATZDATEN',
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

/** Teile einer Zeile: Beschriftung fett, eine taktische Zeit mit fetter Uhrzeit (hhmm) */
export function zeilenTeile(label: string, wert: string): [string, Schnitt][] {
  const w = wert.trim();
  const teile: [string, Schnitt][] = [[label + ' ', 'b']];
  if (istTaktischeZeit(w)) teile.push([w.slice(0, 2), 'n'], [w.slice(2, 6), 'b'], [w.slice(6), 'n']);
  else teile.push([w, 'n']);
  return teile;
}

/** Lfd. Nr. 1 „EINSATZDATEN“: je Zeile „Beschriftung: Wert“, Beschriftung fett. Umbruch mit fetter Breite gemessen (sicher). */
function einsatzdatenBausteine(text: string, messen: Messen): Baustein[] {
  const aus: Baustein[] = [];
  for (const zeile of text.split('\n')) {
    const t = zeileTeilen(zeile);
    const zeilen = umbrechen(zeile, breiteDarstellung, messen, SCHRIFT, 'b');
    zeilen.forEach((z, i) => {
      const b: Baustein = { art: 'text', text: z, schnitt: 'n', h: ZEILENABSTAND };
      if (i === 0 && t && z.startsWith(t.label)) b.teile = zeilenTeile(t.label, z.slice(t.label.length));
      aus.push(b);
    });
  }
  return aus;
}

/** Bricht hervorgehobene Stücke (Korrektur) auf die Breite um; geänderte Wörter fett. */
export function stueckeBausteine(stuecke: Stueck[], breite: number, messen: Messen): Baustein[] {
  // in Wörter mit Schnitt zerlegen, harte Umbrüche erhalten
  const zeilen: [string, Schnitt][][] = [[]];
  for (const st of stuecke) {
    const sch: Schnitt = st.neu ? 'b' : 'n';
    st.text.split(/(\n)/).forEach((teil) => {
      if (teil === '\n') zeilen.push([]);
      else if (teil) zeilen.at(-1)?.push(...teil.split(/( +)/).filter(Boolean).map((w): [string, Schnitt] => [w, sch]));
    });
  }
  const aus: Baustein[] = [];
  const zeile = (teile: [string, Schnitt][]): void => {
    // gleiche Schnitte zusammenfassen, Leerzeichen am Zeilenende weglassen
    while (teile.length && /^ +$/.test(teile.at(-1)?.[0] ?? '')) teile.pop();
    const z: [string, Schnitt][] = [];
    for (const [t, sch] of teile) {
      const l = z.at(-1);
      if (l && l[1] === sch) l[0] += t;
      else z.push([t, sch]);
    }
    aus.push({ art: 'text', text: z.map(([t]) => t).join(''), schnitt: 'n', h: ZEILENABSTAND, teile: z });
  };
  for (const woerterZeile of zeilen) {
    let aktuell: [string, Schnitt][] = [];
    let w = 0;
    for (const [t, sch] of woerterZeile) {
      const tb = messen(t, SCHRIFT, sch);
      if (/^ +$/.test(t)) {
        if (aktuell.length) {
          aktuell.push([t, sch]);
          w += tb;
        }
        continue;
      }
      if (w + tb > breite && aktuell.length) {
        zeile(aktuell);
        aktuell = [];
        w = 0;
      }
      if (tb > breite) {
        // überlanges Wort zeichenweise teilen
        for (const stueck of umbrechen(t, breite, messen, SCHRIFT, sch)) {
          if (aktuell.length) zeile(aktuell);
          aktuell = [[stueck, sch]];
          w = messen(stueck, SCHRIFT, sch);
        }
        continue;
      }
      aktuell.push([t, sch]);
      w += tb;
    }
    zeile(aktuell);
  }
  return aus;
}

function darstellungText(e: Eintrag, bezugText: string | undefined, messen: Messen): Baustein[] {
  if (e.art === 'einsatzdaten') return einsatzdatenBausteine(e.text, messen);
  if (e.art === 'korrektur' && bezugText !== undefined && e.text.trim()) {
    return stueckeBausteine(aenderungenMarkieren(bezugText, e.text), breiteDarstellung, messen);
  }
  return textBausteine(e.text, breiteDarstellung, messen, 'n');
}

/** `bezugText`: Text des korrigierten Eintrags – bei Korrekturen werden Änderungen dagegen fett gesetzt. */
export function bausteine(
  e: Eintrag,
  hinweisListe: string[],
  messen: Messen,
  bezugText?: string
): { darstellung: Baustein[]; bemerkungen: Baustein[] } {
  const darstellung = [
    ...textBausteine(VERMERK[e.art](e), breiteDarstellung, messen, 'b'),
    ...darstellungText(e, bezugText, messen),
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

  for (const e of etb.eintraege) {
    const bezugText = e.art === 'korrektur' ? etb.eintraege.find((x) => x.nr === e.bezug)?.text : undefined;
    let { darstellung, bemerkungen } = bausteine(e, hw.get(e.nr) ?? [], messen, bezugText);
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
      // Passt nicht mehr ganz: auf dieser Seite beginnen und auf der nächsten fortsetzen,
      // damit kein leerer, beschreibbarer Platz zwischen zwei Einträgen bleibt.
      const [d1, d2] = abschneiden(darstellung, frei - 2 * RAND);
      const [b1, b2] = abschneiden(bemerkungen, frei - 2 * RAND);
      if (!d1.length && !b1.length) {
        // nicht einmal eine Zeile passt (oder nur ein unteilbarer Unterschriftsblock folgt) → Rest entwerten
        if (seite.zeilen.length) {
          neueSeite();
          continue;
        }
      }
      seite.zeilen.push({ eintrag: e, fortsetzung, y, h: frei, darstellung: d1, bemerkungen: b1 });
      y = TABELLE.unten;
      darstellung = d2;
      bemerkungen = b2;
      fortsetzung = true;
      if (!darstellung.length && !bemerkungen.length) break;
      neueSeite();
    }
  }
  // Seitenende vor einem Seitenwechsel entwerten (Zeiger y gehört zur letzten Seite)
  seiten.forEach((s, i) => {
    const letzte = s.zeilen.at(-1);
    const ende = letzte ? letzte.y + letzte.h : TABELLE.kopfUnten;
    const istLetzte = i === seiten.length - 1;
    if (TABELLE.unten - ende > SCHLITZ && (!istLetzte || abgeschlossen(etb))) s.entwertetAb = ende;
  });
  return seiten;
}

/** Lfd. Nr. → Seite (1-basiert), auf der der Eintrag beginnt */
export function seiteJeEintrag(seiten: Seite[]): Map<number, number> {
  const m = new Map<number, number>();
  seiten.forEach((s, i) => s.zeilen.forEach((z) => !z.fortsetzung && m.set(z.eintrag.nr, i + 1)));
  return m;
}
