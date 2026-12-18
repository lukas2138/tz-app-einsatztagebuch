// Einsatzdaten beim Anlegen eines ETB (Issue #21).
//
// Alle Felder sind freiwillig. Bis zum ersten Eintrag liegen sie als Entwurf am ETB (`etb.einsatzdaten`)
// und sind änderbar. Beim ersten Eintragen setzt `eintragen()` sie automatisch als Lfd. Nr. 1 „EINSATZDATEN“
// an den Anfang (Vorschau Variante B). Danach gelten sie wie jeder Eintrag als unveränderlich –
// Ergänzungen und Änderungen nur als „KORREKTUR zu Lfd. Nr. 1“. Sind alle Felder leer, entfällt Lfd. Nr. 1.

import { MONATE } from './zeit';

export interface Einsatzdaten {
  alarmierungsweg: string;
  alarmierungszeitpunkt: string;
  anforderer: string;
  auftrag: string;
  einsatzort: string;
  ansprechpartner: string;
  fernmeldeverbindung: string;
}

export type Feld = keyof Einsatzdaten;

/** Reihenfolge und Beschriftung – so stehen sie in Lfd. Nr. 1 */
export const FELDER: readonly { feld: Feld; label: string }[] = [
  { feld: 'alarmierungsweg', label: 'Alarmierungsweg' },
  { feld: 'alarmierungszeitpunkt', label: 'Alarmierungszeitpunkt' },
  { feld: 'anforderer', label: 'Anforderer' },
  { feld: 'auftrag', label: 'Auftrag' },
  { feld: 'einsatzort', label: 'Einsatzort' },
  { feld: 'ansprechpartner', label: 'Ansprechpartner' },
  { feld: 'fernmeldeverbindung', label: 'Fernm.-Verb.' },
];

/** Auswahl für den Alarmierungsweg (alphabetisch) */
export const ALARMIERUNGSWEGE = ['Alarmierungs-App / SMS', 'DME (Funkmeldeempfänger)', 'Funk', 'Persönlich', 'Sonstiges', 'Telefon'] as const;

export const leereEinsatzdaten = (): Einsatzdaten => ({
  alarmierungsweg: '',
  alarmierungszeitpunkt: '',
  anforderer: '',
  auftrag: '',
  einsatzort: '',
  ansprechpartner: '',
  fernmeldeverbindung: '',
});

export function einsatzdatenNormalisieren(o: unknown): Einsatzdaten | undefined {
  if (!o || typeof o !== 'object') return undefined;
  const r = o as Record<string, unknown>;
  const d = leereEinsatzdaten();
  for (const { feld } of FELDER) d[feld] = r[feld] == null ? '' : String(r[feld]);
  return istLeer(d) ? undefined : d;
}

export const istLeer = (d: Einsatzdaten | undefined): boolean => !d || FELDER.every(({ feld }) => !d[feld].trim());

const ZEIT = new RegExp(`^(0[1-9]|[12]\\d|3[01])([01]\\d|2[0-3])[0-5]\\d(${MONATE.join('|')})\\d{2}$`);

/** Schreibweise vereinheitlichen: Leerzeichen weg, Monat in Großbuchstaben */
export const zeitVereinheitlichen = (s: string): string => s.replace(/\s+/g, '').toUpperCase();

/** Gültige taktische Zeitangabe TThhmmMMMJJ (oder leer) */
export const zeitGueltig = (s: string): boolean => !s.trim() || ZEIT.test(zeitVereinheitlichen(s));

/** Text von Lfd. Nr. 1: je Feld eine Zeile „Beschriftung: Wert“, leere Felder entfallen. */
export function alsText(d: Einsatzdaten): string {
  return FELDER.filter(({ feld }) => d[feld].trim())
    .map(({ feld, label }) => {
      const wert = feld === 'alarmierungszeitpunkt' ? zeitVereinheitlichen(d[feld]) : d[feld].trim();
      return `${label}: ${wert}`;
    })
    .join('\n');
}

/** Teilt eine Zeile von Lfd. Nr. 1 in Beschriftung und Wert (für fette Beschriftung in PDF und App). */
export function zeileTeilen(zeile: string): { label: string; wert: string } | null {
  for (const { label } of FELDER) {
    if (zeile.startsWith(label + ':')) return { label: label + ':', wert: zeile.slice(label.length + 1) };
  }
  return null;
}

/** Wert ist eine taktische Zeitangabe → hhmm fett darstellen */
export const istTaktischeZeit = (wert: string): boolean => ZEIT.test(wert.trim());
