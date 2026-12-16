// Übernahme von Zwischenständen aus der App „Lagekarte“ (tz-app-lagekarte) – Issue #16.
//
// Die PDF trägt die Lage als eingebettete Datei „tz-lagekarte.json“ (Format „tz-lagekarte“). Aus ihr wird ein kurzer Eintrag
// vorbereitet, die PDF selbst wird Anlage. Eingetragen wird erst mit „Eintragen“.

import { datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

export const PDF_DATEN_LAGEKARTE = 'tz-lagekarte.json';

export interface Lagekarte {
  einsatz: string;
  uebung: boolean;
  /** Zeitpunkt der letzten inhaltlichen Änderung (ISO) */
  stand: string;
  wetter: string;
  /** Stärke an der Einsatzstelle, leer = keine Kräfteübersicht übernommen */
  staerke: string;
  konten: { nr: string; stelle: string }[];
}

const str = (v: unknown): string => (v == null ? '' : String(v)).trim();
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);

/** Führer/Unterführer/Helfer=Gesamt aller Einheiten in der Spalte „Einsatzstelle“ */
function staerkeVor(einheiten: Record<string, unknown>[]): string {
  const s = [0, 1, 2].map((i) =>
    einheiten.filter((e) => e.spalte === 'e').reduce((n, e) => n + (Number.parseInt(str((Array.isArray(e.st) ? e.st : [])[i]), 10) || 0), 0)
  );
  const gesamt = s.reduce((a, b) => a + b, 0);
  return gesamt ? `${s.join('/')}=${gesamt}` : '';
}

export function lagekarteLesen(json: string): Lagekarte {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten der Lagekarte sind beschädigt.');
  }
  const l = liste(obj(o).lagen)[0];
  const stand = str(l?.geaendert);
  if (obj(o).format !== 'tz-lagekarte' || !l || Number.isNaN(Date.parse(stand))) throw new Error('Keine Lagekarte aus der App „Lagekarte“.');
  return {
    einsatz: str(l.einsatz),
    uebung: l.uebung === true,
    stand,
    wetter: str(obj(l.wetter).text),
    staerke: staerkeVor(liste(obj(l.kraefte).einheiten)),
    konten: liste(l.konten)
      .map((k) => ({ nr: str(obj(k.konto).nr), stelle: str(obj(k.konto).st).split('\n').map((z) => z.trim()).filter(Boolean).join(', ') }))
      .sort((a, b) => a.nr.localeCompare(b.nr, 'de', { numeric: true })),
  };
}

export async function lagekarteAusPdf(bytes: Uint8Array): Promise<Lagekarte> {
  const json = await datenAuslesen(bytes, PDF_DATEN_LAGEKARTE);
  if (!json) throw new Error('Diese PDF enthält keine Daten aus der App „Lagekarte“. Andere Dateien über „📎 Anlage“ anhängen.');
  return lagekarteLesen(json);
}

/** Lagekarte_Hochwasser_161534DEZ26.pdf – mit Stand, damit Zwischenstände unterscheidbar sind */
export const anlageName = (l: Lagekarte): string =>
  `${['Lagekarte', l.einsatz.slice(0, 40), taktisch(l.stand)].filter(Boolean).join('_').replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/[-.]+$/, '')}.pdf`;

export function eintragVorschlag(l: Lagekarte): { text: string; bem: string } {
  const zeilen = [
    `LAGEKARTE${l.uebung ? ' (ÜBUNG)' : ''} – Stand ${taktisch(l.stand)}`,
    l.einsatz ? `Einsatz: ${l.einsatz}` : '',
    l.staerke ? `Stärke an der Einsatzstelle: ${l.staerke}` : '',
    ...l.konten.map((k) => `Schadenkonto ${k.nr || 'ohne Nr.'}${k.stelle ? `: ${k.stelle}` : ''}`),
    l.wetter ? `Wetter: ${l.wetter}` : '',
  ];
  return { text: zeilen.filter(Boolean).join('\n'), bem: '' };
}

/** Adressen, unter denen die App „Lagekarte“ läuft */
export function lagekarteHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://lagekarte.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
