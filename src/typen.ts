// Datentypen des Einsatztagebuchs (ETB) und Normalisierung gespeicherter/importierter Daten.

import { einsatzdatenNormalisieren, type Einsatzdaten } from './einsatzdaten';

/** Art eines Eintrags */
export type Art = 'eintrag' | 'korrektur' | 'anlage' | 'uebergabe' | 'abschluss' | 'einsatzdaten';

/** Anlage: Metadaten im Eintrag, der Inhalt liegt in IndexedDB unter dem Schlüssel `h`. */
export interface Anlage {
  /** Dateiname */
  name: string;
  /** MIME-Typ */
  typ: string;
  /** Größe in Byte */
  groesse: number;
  /** SHA-256 des Inhalts (hex) – zugleich Speicherschlüssel */
  h: string;
}

/** Unterschrift bei Übergabe oder Abschluss */
export interface Unterschrift {
  /** Rolle, z. B. „Übergeben von“, „Übernommen von“, „Geführt von“ */
  rolle: string;
  name: string;
  funktion: string;
  /** Unterschrift als PNG (data-URL); fehlt, wenn auf Papier unterschrieben wird oder nicht mitgeteilt wurde */
  bild?: string;
  /** SHA-256 des Bildes (hex) – bleibt in der Prüfkette, auch wenn das Bild nicht mitgeteilt wird */
  bildH?: string;
}

export interface Eintrag {
  /** laufende Nummer, beginnend bei 1 */
  nr: number;
  /** Zeitpunkt der Eintragung (ISO) */
  zeit: string;
  art: Art;
  /** Darstellung der Ereignisse */
  text: string;
  /** Bemerkungen */
  bem: string;
  /** Bei Korrektur bzw. nachgereichter Anlage: Lfd. Nr. des betroffenen Eintrags */
  bezug?: number;
  anlagen: Anlage[];
  sig: Unterschrift[];
  /** Prüfsumme (SHA-256 über vorige Prüfsumme + Inhalt) */
  h: string;
}

export interface Etb {
  id: string;
  /** Feld „Einsatz“ */
  einsatz: string;
  /** Zeitpunkt, zu dem „Einsatz“ ausgefüllt wurde (ISO) – Grundlage für „Datum“ oben rechts */
  beginn: string;
  eintraege: Eintrag[];
  /** Einsatzdaten als Entwurf bis zum ersten Eintrag – dann werden sie Lfd. Nr. 1 (siehe einsatzdaten.ts) */
  einsatzdaten?: Einsatzdaten;
  erstellt: string;
  geaendert?: string;
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const ARTEN: Art[] = ['eintrag', 'korrektur', 'anlage', 'uebergabe', 'abschluss', 'einsatzdaten'];
const liste = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object') : [];

function anlage(o: Record<string, unknown>): Anlage {
  return { name: str(o.name), typ: str(o.typ), groesse: Number(o.groesse) || 0, h: str(o.h) };
}

function unterschrift(o: Record<string, unknown>): Unterschrift {
  const u: Unterschrift = { rolle: str(o.rolle), name: str(o.name), funktion: str(o.funktion) };
  if (typeof o.bild === 'string' && o.bild.startsWith('data:image/')) u.bild = o.bild;
  if (typeof o.bildH === 'string' && o.bildH) u.bildH = o.bildH;
  return u;
}

function eintrag(o: Record<string, unknown>): Eintrag {
  const art = ARTEN.includes(o.art as Art) ? (o.art as Art) : 'eintrag';
  const e: Eintrag = {
    nr: Number(o.nr) || 0,
    zeit: str(o.zeit),
    art,
    text: str(o.text),
    bem: str(o.bem),
    anlagen: liste(o.anlagen).map(anlage),
    sig: liste(o.sig).map(unterschrift),
    h: str(o.h),
  };
  const bezug = Number(o.bezug);
  if (Number.isInteger(bezug) && bezug > 0) e.bezug = bezug;
  return e;
}

/** Bringt beliebige (z. B. importierte) Daten in die aktuelle Form. */
export function normalisieren(o: unknown): Etb | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if (!r.id) return null;
  const etb: Etb = {
    id: str(r.id),
    einsatz: str(r.einsatz),
    beginn: str(r.beginn),
    eintraege: liste(r.eintraege).map(eintrag),
    erstellt: str(r.erstellt) || new Date().toISOString(),
  };
  if (typeof r.geaendert === 'string') etb.geaendert = r.geaendert;
  const ed = etb.eintraege.length ? undefined : einsatzdatenNormalisieren(r.einsatzdaten);
  if (ed) etb.einsatzdaten = ed;
  return etb;
}
