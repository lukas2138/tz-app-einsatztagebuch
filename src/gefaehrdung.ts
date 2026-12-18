// Übernahme von Gefährdungsbeurteilungen aus der App „Gefährdungsbeurteilung“ (tz-app-gefaehrdungsbeurteilung) – Issue #25.
//
// Die PDF trägt die Beurteilung als eingebettete Datei „tz-gefaehrdung.json“ (Format „tz-gefaehrdung“). Jede Gefahr bringt
// ihren Namen mit, eine eigene Gefahrenliste braucht das ETB deshalb nicht. Aus den Daten wird ein Eintrag vorbereitet,
// die PDF selbst wird Anlage. Eingetragen wird erst mit „Eintragen“. Die Gesamtbewertung steht immer in der ersten Zeile.

import { datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

export const PDF_DATEN_GEFAEHRDUNG = 'tz-gefaehrdung.json';

type Stufe = 'gering' | 'mittel' | 'hoch';
const RANG: Record<string, number> = { gering: 1, mittel: 2, hoch: 3 };

export interface Gefaehrdung {
  nr: string;
  einsatzstelle: string;
  erfasser: string;
  /** Datum und Uhrzeit (ISO); leer bei einem Entwurf */
  zeit: string;
  /** Lfd. Nr. der Beurteilung, die neu bewertet wurde */
  bezugNr: string | null;
  /** höchste Einzelstufe, null = keine Gefahr mit gering/mittel/hoch */
  gesamt: Stufe | null;
  hoch: string[];
  mittel: string[];
  gering: string[];
  /** festgeschrieben (mit Prüfsumme) */
  fest: boolean;
}

const str = (v: unknown): string => (v == null ? '' : String(v)).trim();
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export function gefaehrdungLesen(json: string): Gefaehrdung {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten der Gefährdungsbeurteilung sind beschädigt.');
  }
  const r = obj(o);
  const b = Array.isArray(r.beurteilungen) ? obj(r.beurteilungen[0]) : null;
  if (r.format !== 'tz-gefaehrdung' || !b || !Array.isArray(b.gefahren)) throw new Error('Keine Gefährdungsbeurteilung aus der App „Gefährdungsbeurteilung“.');
  const gefahren = b.gefahren.map(obj).filter((g) => str(g.name));
  const mit = (s: Stufe): string[] => gefahren.filter((g) => g.s === s).map((g) => str(g.name));
  let gesamt: Stufe | null = null;
  for (const g of gefahren) if ((RANG[str(g.s)] ?? 0) > (gesamt ? RANG[gesamt] ?? 0 : 0)) gesamt = str(g.s) as Stufe;
  const bezug = obj(b.bezug);
  return {
    nr: str(b.nr),
    einsatzstelle: str(b.einsatzstelle).replace(/\s*\n\s*/g, ', '),
    erfasser: str(b.erfasser),
    zeit: str(b.zeit),
    bezugNr: b.bezug ? str(bezug.nr) || '?' : null,
    gesamt,
    hoch: mit('hoch'),
    mittel: mit('mittel'),
    gering: mit('gering'),
    fest: !!str(b.h),
  };
}

export async function gefaehrdungAusPdf(bytes: Uint8Array): Promise<Gefaehrdung> {
  const json = await datenAuslesen(bytes, PDF_DATEN_GEFAEHRDUNG);
  if (!json) throw new Error('Diese PDF enthält keine Daten aus der App „Gefährdungsbeurteilung“. Andere Dateien über „📎 Anlage“ anhängen.');
  return gefaehrdungLesen(json);
}

/** Bezeichnung in Meldungen des ETB, z. B. „Gefährdungsbeurteilung Nr. 3“ */
export const bezeichnung = (g: Gefaehrdung): string => `Gefährdungsbeurteilung${g.nr ? ` Nr. ${g.nr}` : ''}`;

/** Gefaehrdungsbeurteilung_Nr3_181142DEZ26.pdf – wie in der App */
export const anlageName = (g: Gefaehrdung): string =>
  `${['Gefaehrdungsbeurteilung', g.nr ? `Nr${g.nr}` : '', g.zeit ? taktisch(g.zeit) : ''].filter(Boolean).join('_').replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/[-.]+$/, '')}.pdf`;

export function eintragVorschlag(g: Gefaehrdung): { text: string; bem: string } {
  const zeilen = [
    `GEFÄHRDUNGSBEURTEILUNG${g.nr ? ` Nr. ${g.nr}` : ''} – Gesamt: ${g.gesamt ? g.gesamt.toUpperCase() : 'nicht bewertet'}${g.fest ? '' : ' (ENTWURF)'}`,
    g.bezugNr ? `Neubewertung zu Nr. ${g.bezugNr}` : '',
    g.einsatzstelle ? `Einsatzstelle: ${g.einsatzstelle}` : '',
    g.hoch.length ? `Hoch: ${g.hoch.join(', ')}` : '',
    g.mittel.length ? `Mittel: ${g.mittel.join(', ')}` : '',
    g.erfasser ? `Erfasser: ${g.erfasser}` : '',
  ];
  return { text: zeilen.filter(Boolean).join('\n'), bem: '' };
}

/** Adressen, unter denen die App „Gefährdungsbeurteilung“ läuft */
export function gefaehrdungHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://gefaehrdung.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
