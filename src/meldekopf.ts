// Sammel-PDF der App Meldekopf (meldekopf.erfassungsbogen.app, github.com/wattnpapa/meldekopf) als Eintrag übernehmen – Issue #23.
//
// Der Meldekopf ist keine TZ-App. Seine Sammel-PDF trägt die ganze Einsatz-Sammlung als eingebettete Datei „einsatz-sammlung.json“
// (Umschlag „eeb-einsatz“ mit Anwesenheits-Status und allen Fassungen je Einheit) und zusätzlich alle Bögen als „einsatz.json“.
// Die Bögen haben das Format des Erfassungsbogens und werden mit `bogenLesen` aus src/erfassungsbogen.ts gelesen.
//
// Welche Fassung einer Einheit gilt, folgt dem Meldekopf (src/app/fassung-vorrang.ts `geltendeJeEinheit` und
// vendor/bos-meldekopf `neuesteJeEinheit`, EUPL-1.2): von der Führungsstelle verdrängte Fassungen zählen nicht, sonst die neueste nach
// Stand des Bogens, bei Gleichstand nach Empfangszeit. In die Summe zählen nur anwesende Einheiten; Übungsbögen nur in einer Übung.
//
// Aus der PDF wird ein Eintrag vorbereitet, die vollständige Sammel-PDF wird Anlage. Eingetragen wird erst mit „Eintragen“.

import { bogenLesen, bogenName, staerkeText, type Bogen } from './erfassungsbogen';
import { datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

/** Eingebettete vollständige Einsatz-Sammlung der Sammel-PDF */
export const MK_SAMMLUNG_DATEI = 'einsatz-sammlung.json';
/** Eingebettete Bögen der Sammel-PDF (JSON-Array, ohne Status) */
export const MK_BOEGEN_DATEI = 'einsatz.json';

const ANWESEND = 0;
const ABGERUECKT = 1;
const UEBUNG = 1;

/** Eine Einheit aus der Sammel-PDF */
export interface MkEinheit {
  bogen: Bogen;
  /** Teil nach einer Aufteilung, z. B. „Teil A“ */
  teil: string;
  /** null = Status unbekannt (PDF ohne einsatz-sammlung.json) */
  status: 'anwesend' | 'abgerueckt' | null;
}

export interface Sammlung {
  einsatz: string;
  uebung: boolean;
  /** Zeitpunkt der letzten Änderung der Sammlung (ISO), sonst leer */
  stand: string;
  einheiten: MkEinheit[];
  /** Bögen, die nicht gelesen werden konnten */
  unlesbar: number;
}

const objekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const zahl = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

interface Eintrag {
  id: string;
  schluessel: string;
  empfangen: number;
  stand: number;
  status: number;
  teil: string;
  ersetztDurch: string;
  bogen: unknown;
}

const istNeuer = (a: Eintrag, b: Eintrag): boolean => (a.stand !== b.stand ? a.stand > b.stand : a.empfangen > b.empfangen);

function neuesteJeEinheit(liste: Eintrag[]): Eintrag[] {
  const kopf = new Map<string, Eintrag>();
  for (const e of liste) {
    const bisher = kopf.get(e.schluessel);
    if (!bisher || istNeuer(e, bisher)) kopf.set(e.schluessel, e);
  }
  return [...kopf.values()];
}

/** Geltende Fassung je Einheit wie im Meldekopf */
function geltendeJeEinheit(alle: Eintrag[]): Eintrag[] {
  if (!alle.some((e) => e.ersetztDurch)) return neuesteJeEinheit(alle);
  const ids = new Set(alle.map((e) => e.id));
  const verdraengt = (e: Eintrag): boolean => !!e.ersetztDurch && e.ersetztDurch !== e.id && ids.has(e.ersetztDurch);
  const koepfe = neuesteJeEinheit(alle.filter((e) => !verdraengt(e)));
  const vertreten = new Set(koepfe.map((k) => k.schluessel));
  const rest = alle.filter((e) => !vertreten.has(e.schluessel));
  return rest.length === 0 ? koepfe : [...koepfe, ...neuesteJeEinheit(rest)];
}

function bogenOderNull(v: unknown): Bogen | null {
  try {
    return bogenLesen(JSON.stringify(v));
  } catch {
    return null;
  }
}

const sortieren = (l: MkEinheit[]): MkEinheit[] =>
  l.sort((a, b) => bogenName(a.bogen).localeCompare(bogenName(b.bogen), 'de') || a.teil.localeCompare(b.teil, 'de'));

/** Liest die Einsatz-Sammlung (Inhalt von einsatz-sammlung.json) */
export function sammlungLesen(json: string): Sammlung {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten des Meldekopfs sind beschädigt.');
  }
  if (!objekt(o) || o.typ !== 'eeb-einsatz' || !objekt(o.einsatz) || !Array.isArray(o.einsatz.eintraege)) {
    throw new Error('Die Daten des Meldekopfs sind beschädigt.');
  }
  const s = o.einsatz;
  const eintraege: Eintrag[] = (s.eintraege as unknown[]).filter(objekt).map((e) => ({
    id: text(e.id),
    schluessel: text(e.einheitSchluessel),
    empfangen: zahl(e.empfangenAm),
    stand: objekt(e.bogen) ? zahl(e.bogen.stand) : 0,
    status: zahl(e.status),
    teil: text(e.teilEtikett),
    ersetztDurch: text(e.ersetztDurch),
    bogen: e.bogen,
  }));
  const einheiten: MkEinheit[] = [];
  let unlesbar = 0;
  for (const e of geltendeJeEinheit(eintraege)) {
    // In eine andere Einheit aufgegangene Teile stecken in deren Zahlen – nicht doppelt aufführen
    if (e.status !== ANWESEND && e.status !== ABGERUECKT) continue;
    const bogen = bogenOderNull(e.bogen);
    if (!bogen) {
      unlesbar++;
      continue;
    }
    einheiten.push({ bogen, teil: e.teil, status: e.status === ANWESEND ? 'anwesend' : 'abgerueckt' });
  }
  const geaendert = zahl(s.geaendert);
  return {
    einsatz: text(s.name),
    uebung: s.art === UEBUNG,
    stand: geaendert ? new Date(geaendert).toISOString() : '',
    einheiten: sortieren(einheiten),
    unlesbar,
  };
}

/** Rückfall: nur die Bögen (Inhalt von einsatz.json), ohne Status und Einsatzname */
export function boegenLesen(json: string): Sammlung {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten des Meldekopfs sind beschädigt.');
  }
  if (!Array.isArray(o)) throw new Error('Die Daten des Meldekopfs sind beschädigt.');
  const einheiten: MkEinheit[] = [];
  let unlesbar = 0;
  for (const v of o) {
    const bogen = bogenOderNull(v);
    if (bogen) einheiten.push({ bogen, teil: '', status: null });
    else unlesbar++;
  }
  return { einsatz: '', uebung: false, stand: '', einheiten: sortieren(einheiten), unlesbar };
}

/** Liest die Sammlung aus der Sammel-PDF; wirft, wenn die PDF keine enthält. */
export async function meldekopfAusPdf(bytes: Uint8Array): Promise<Sammlung> {
  const sammlung = await datenAuslesen(bytes, MK_SAMMLUNG_DATEI).catch(() => null);
  if (sammlung) return sammlungLesen(sammlung);
  const boegen = await datenAuslesen(bytes, MK_BOEGEN_DATEI).catch(() => null);
  if (boegen) return boegenLesen(boegen);
  throw new Error(
    'Diese PDF ist keine Sammel-PDF des Meldekopfs. Nur die Sammel-PDF von meldekopf.erfassungsbogen.app lässt sich so übernehmen – einzelne Bögen über „⤓ Erfassungsbogen übernehmen“, andere Dateien über „📎 Anlage“.'
  );
}

/** Zählt die Einheit in die Summe? Wie im Meldekopf: anwesend, Übungsbögen nur in einer Übung. */
const zaehlt = (s: Sammlung, e: MkEinheit): boolean => e.status !== 'abgerueckt' && (s.uebung || !e.bogen.uebung);

function zeile(s: Sammlung, e: MkEinheit): string[] {
  const name = `${bogenName(e.bogen)}${e.teil ? ` (${e.teil})` : ''}`;
  const uebung = e.bogen.uebung && !s.uebung ? ' (ÜBUNG, zählt nicht)' : e.bogen.uebung ? ' (ÜBUNG)' : '';
  return [`– ${name}${uebung}, Stärke ${staerkeText(e.bogen.st)}`, ...e.bogen.fahrzeuge.map((f) => `   · ${f}`)];
}

const einheitenWort = (n: number): string => `${n} ${n === 1 ? 'Einheit' : 'Einheiten'}`;

/** Text des Eintrags: Einsatz, Summe der anwesenden Einheiten, je Einheit Stärke und Fahrzeuge, abgerückte Einheiten */
export function eintragVorschlag(s: Sammlung): { text: string; bem: string } {
  const titel = `Meldekopf${s.einsatz ? ` „${s.einsatz}“` : ''}${s.uebung ? ' (ÜBUNG)' : ''}`;
  const bem = s.unlesbar ? `${s.unlesbar} ${s.unlesbar === 1 ? 'Bogen' : 'Bögen'} nicht lesbar – siehe Anlage` : '';
  if (s.einheiten.length && s.einheiten.every((e) => e.status === null)) {
    // PDF ohne Einsatz-Sammlung: Anwesenheit unbekannt, keine Summe
    return { text: [`${titel}: ${einheitenWort(s.einheiten.length)} (Anwesenheit nicht angegeben)`, ...s.einheiten.flatMap((e) => zeile(s, e))].join('\n'), bem };
  }
  const anwesend = s.einheiten.filter((e) => e.status === 'anwesend');
  const abgerueckt = s.einheiten.filter((e) => e.status === 'abgerueckt');
  const summe = anwesend.filter((e) => zaehlt(s, e)).reduce<[number, number, number]>((a, e) => [a[0] + e.bogen.st[0], a[1] + e.bogen.st[1], a[2] + e.bogen.st[2]], [0, 0, 0]);
  const zeilen = [`${titel}: ${einheitenWort(anwesend.length)} anwesend, Stärke ${staerkeText(summe)}`];
  if (anwesend.length) zeilen.push('Anwesend:', ...anwesend.flatMap((e) => zeile(s, e)));
  if (abgerueckt.length) zeilen.push('Abgerückt:', ...abgerueckt.map((e) => `– ${bogenName(e.bogen)}${e.teil ? ` (${e.teil})` : ''}`));
  return { text: zeilen.join('\n'), bem };
}

/** Name der Anlage, z. B. Meldekopf_Hochwasser-Lehrte_181042DEZ26.pdf */
export function anlageName(s: Sammlung): string {
  const sauber = (t: string): string => t.replace(/[^\p{L}\p{N}.-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return ['Meldekopf', sauber(s.einsatz), s.stand ? taktisch(s.stand) : ''].filter(Boolean).join('_') + '.pdf';
}

/** Kurzbezeichnung für Meldungen der Oberfläche */
export const bezeichnung = (s: Sammlung): string => `Meldekopf${s.einsatz ? ` „${s.einsatz}“` : ''}`;
