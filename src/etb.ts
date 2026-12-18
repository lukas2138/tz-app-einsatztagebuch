// Fachlogik des Einsatztagebuchs – ohne Oberfläche und Speicher, damit sie testbar bleibt.
//
// Grundsatz: Eingetragene Zeilen werden nie verändert oder gelöscht. Korrekturen, nachgereichte
// Anlagen, Übergaben und der Abschluss sind jeweils eigene, neue Einträge mit eigener Lfd. Nr.

import { alsText, istLeer, zeitGueltig } from './einsatzdaten';
import { anker, pruefsumme, sha256 } from './kette';
import type { Anlage, Art, Eintrag, Etb, Unterschrift } from './typen';

export interface NeuerEintrag {
  art?: Art;
  text: string;
  bem?: string;
  bezug?: number;
  anlagen?: Anlage[];
  sig?: Unterschrift[];
}

export const abgeschlossen = (etb: Etb): boolean => etb.eintraege.some((e) => e.art === 'abschluss');

/** Feld „Einsatz“ setzen. „Datum“ wird beim ersten Ausfüllen auf den aktuellen Tag gesetzt. */
export function einsatzSetzen(etb: Etb, text: string, jetzt = new Date()): void {
  if (etb.eintraege.length) throw new Error('Der Einsatz ist nach dem ersten Eintrag festgeschrieben.');
  etb.einsatz = text;
  if (!text.trim()) etb.beginn = '';
  else if (!etb.beginn) etb.beginn = jetzt.toISOString();
}

/**
 * Hängt einen neuen Eintrag an. Lfd. Nr. sowie Datum/Uhrzeit werden automatisch vergeben.
 * Beim ersten Eintrag werden vorhandene Einsatzdaten vorher automatisch als Lfd. Nr. 1 „EINSATZDATEN“ eingetragen.
 */
export async function eintragen(etb: Etb, neu: NeuerEintrag, jetzt = new Date()): Promise<Eintrag> {
  if (!etb.einsatz.trim()) throw new Error('Bitte zuerst das Feld „Einsatz“ ausfüllen.');
  if (abgeschlossen(etb)) throw new Error('Das Einsatztagebuch ist abgeschlossen.');
  const art = neu.art ?? (neu.bezug ? 'korrektur' : 'eintrag');
  if (art === 'einsatzdaten') throw new Error('Einsatzdaten werden automatisch als Lfd. Nr. 1 eingetragen.');
  const text = neu.text.trim();
  const sig = neu.sig ?? [];
  const anlagen = neu.anlagen ?? [];
  if (!text && !anlagen.length && !sig.length) throw new Error('Der Eintrag ist leer.');
  if (neu.bezug !== undefined && !etb.eintraege.some((e) => e.nr === neu.bezug)) {
    throw new Error(`Lfd. Nr. ${neu.bezug} gibt es nicht.`);
  }
  const ed = etb.eintraege.length ? undefined : etb.einsatzdaten;
  if (ed && !zeitGueltig(ed.alarmierungszeitpunkt)) {
    throw new Error('Alarmierungszeitpunkt bitte im Format TThhmmMMMJJ angeben (z. B. 180947DEZ26) oder leer lassen.');
  }
  for (const s of sig) if (s.bild && !s.bildH) s.bildH = await sha256(s.bild);

  if (ed && !istLeer(ed)) {
    await anhaengen(etb, { art: 'einsatzdaten', text: alsText(ed), bem: '', anlagen: [], sig: [] }, jetzt);
  }
  delete etb.einsatzdaten;
  return anhaengen(etb, { art, text, bem: (neu.bem ?? '').trim(), anlagen, sig, ...(neu.bezug !== undefined ? { bezug: neu.bezug } : {}) }, jetzt);
}

async function anhaengen(etb: Etb, inhalt: Omit<Eintrag, 'h' | 'nr' | 'zeit'>, jetzt: Date): Promise<Eintrag> {
  const letzter = etb.eintraege.at(-1);
  // Zeit nie vor dem vorigen Eintrag (z. B. falsch gestellte Uhr auf einem zweiten Gerät)
  const zeit = letzter && new Date(letzter.zeit) > jetzt ? letzter.zeit : jetzt.toISOString();
  const ohneH: Omit<Eintrag, 'h'> = { nr: (letzter?.nr ?? 0) + 1, zeit, ...inhalt };
  const vorher = letzter ? letzter.h : await anker(etb);
  const e: Eintrag = { ...ohneH, h: await pruefsumme(vorher, ohneH) };
  etb.eintraege.push(e);
  return e;
}

/** Lfd. Nr., die der nächste Eintrag bekommt (bei vorhandenen Einsatzdaten vor dem ersten Eintrag: 2) */
export function naechsteNr(etb: Etb): number {
  const letzte = etb.eintraege.at(-1)?.nr ?? 0;
  return letzte + 1 + (!etb.eintraege.length && !istLeer(etb.einsatzdaten) ? 1 : 0);
}

/** Lfd. Nr. → Lfd. Nrn. der Einträge, die sich darauf beziehen (Korrekturen bzw. Anlagen). */
export function verweise(etb: Etb, art: Art): Map<number, number[]> {
  const m = new Map<number, number[]>();
  for (const e of etb.eintraege) {
    if (e.art !== art || e.bezug === undefined) continue;
    m.set(e.bezug, [...(m.get(e.bezug) ?? []), e.nr]);
  }
  return m;
}

/** Bezeichnung einer Anlage: „Anl. 7.2“ = 2. Anlage zu Lfd. Nr. 7 */
export const anlagenNr = (nr: number, index: number): string => `Anl. ${nr}.${index + 1}`;

/** Wer führt das ETB derzeit? (zuletzt „Übernommen von“ oder „Übergeben von“) */
export function fuehrendePerson(etb: Etb): { name: string; funktion: string } | null {
  for (let i = etb.eintraege.length - 1; i >= 0; i--) {
    const e = etb.eintraege[i];
    if (!e || e.art !== 'uebergabe') continue;
    const s = e.sig.find((x) => x.rolle === ROLLE.uebernommen) ?? e.sig[0];
    if (s?.name) return { name: s.name, funktion: s.funktion };
  }
  return null;
}

export const ROLLE = {
  uebergeben: 'Übergeben von (geführt bis jetzt)',
  uebernommen: 'Übernommen von',
  gefuehrt: 'Geführt von',
} as const;

// ---------- Zusammenführen bei Weitergabe ----------

export type Ergebnis =
  | { art: 'neu'; etb: Etb }
  | { art: 'ergaenzt'; etb: Etb; neueEintraege: number }
  | { art: 'gleich'; etb: Etb }
  | { art: 'abweichend'; etb: Etb };

/** Ergänzt fehlende Unterschriftsbilder aus einer anderen Fassung desselben Eintrags. */
function bilderErgaenzen(ziel: Eintrag, quelle: Eintrag | undefined): void {
  if (!quelle || quelle.h !== ziel.h) return;
  ziel.sig.forEach((s, i) => {
    const q = quelle.sig[i];
    if (!s.bild && q?.bild && q.bildH === s.bildH) s.bild = q.bild;
  });
}

/**
 * Führt ein eingelesenes ETB mit dem lokalen (gleiche Kennung) zusammen.
 *   - eingelesen setzt lokal fort  → fehlende Einträge werden angehängt
 *   - lokal ist schon weiter/gleich → nichts zu tun
 *   - beide wurden getrennt weitergeführt → das eingelesene wird als eigenes ETB abgelegt
 */
export function zusammenfuehren(lokal: Etb | null, ein: Etb, neueId: () => string): Ergebnis {
  if (!lokal) return { art: 'neu', etb: ein };
  let gemeinsam = 0;
  while (
    gemeinsam < lokal.eintraege.length &&
    gemeinsam < ein.eintraege.length &&
    lokal.eintraege[gemeinsam]?.h === ein.eintraege[gemeinsam]?.h
  ) {
    gemeinsam++;
  }
  const kopfGleich = lokal.einsatz === ein.einsatz && lokal.beginn === ein.beginn;
  if (kopfGleich || !lokal.eintraege.length) {
    if (gemeinsam === lokal.eintraege.length) {
      const etb: Etb = { ...lokal, einsatz: ein.einsatz, beginn: ein.beginn, eintraege: [...lokal.eintraege] };
      if (!lokal.eintraege.length) {
        if (ein.einsatzdaten && !ein.eintraege.length) etb.einsatzdaten = ein.einsatzdaten;
        else delete etb.einsatzdaten;
      }
      lokal.eintraege.forEach((e, i) => bilderErgaenzen(e, ein.eintraege[i]));
      const dazu = ein.eintraege.slice(gemeinsam);
      etb.eintraege.push(...dazu);
      return dazu.length ? { art: 'ergaenzt', etb, neueEintraege: dazu.length } : { art: 'gleich', etb };
    }
    if (gemeinsam === ein.eintraege.length) {
      lokal.eintraege.forEach((e, i) => bilderErgaenzen(e, ein.eintraege[i]));
      return { art: 'gleich', etb: lokal };
    }
  }
  return { art: 'abweichend', etb: { ...ein, id: neueId(), einsatz: ein.einsatz } };
}
