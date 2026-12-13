// Übernahme von Meldungen aus der App „Meldung“ (tz-app-meldung, Allgemeiner Meldevordruck Fb Fü 1) – Issue #9.
//
// Jede Meldungs-PDF trägt die Meldung als eingebettete Datei „tz-meldung.json“ (Format „tz-meldung“).
// Aus diesen Daten wird ein Eintrag vorbereitet (Darstellung der Ereignisse, Bemerkungen), die PDF selbst wird Anlage.
// Eingetragen wird erst, wenn der Nutzer „Eintragen“ tippt – Einträge bleiben unveränderlich.
//
// Direkte Übergabe auf demselben Gerät (postMessage):
//   Meldung öffnet das ETB mit „#meldung-empfang“ → ETB: { art: 'tz-etb-bereit' } an window.opener
//   → Meldung: { art: 'tz-meldung', name, pdf } → ETB: { art: 'tz-etb-ergebnis', ok, text }

import { datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

export interface Meldung {
  nr: string;
  wege: string[];
  fax: string;
  absender: string;
  empfaenger: string;
  ausgang: string;
  eingang: string;
  inhalt: string;
  verfasser: string;
  abfassung: string;
  erledigung: string;
  /** Prüfsumme der Meldung; leer = Entwurf */
  h: string;
}

const WEG_TEXT: Record<string, string> = { funk: 'Funk', melder: 'Melder', telefon: 'Telefon', fax: 'Fax' };
const str = (v: unknown): string => (v == null ? '' : String(v));

/** Liest die Meldung aus dem Inhalt von „tz-meldung.json“. */
export function meldungLesen(json: string): Meldung {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Meldungsdaten sind beschädigt.');
  }
  const r = o as { format?: unknown; meldungen?: unknown };
  const m = Array.isArray(r?.meldungen) ? (r.meldungen[0] as Record<string, unknown> | undefined) : undefined;
  if (r?.format !== 'tz-meldung' || !m || typeof m !== 'object') throw new Error('Keine Meldung aus der App „Meldung“.');
  return {
    nr: str(m.nr),
    wege: Array.isArray(m.wege) ? m.wege.map(str) : [],
    fax: str(m.fax),
    absender: str(m.absender),
    empfaenger: str(m.empfaenger),
    ausgang: str(m.ausgang),
    eingang: str(m.eingang),
    inhalt: str(m.inhalt),
    verfasser: str(m.verfasser),
    abfassung: str(m.abfassung),
    erledigung: str(m.erledigung),
    h: str(m.h),
  };
}

/** Liest die Meldung aus einer Meldungs-PDF. */
export async function meldungAusPdf(bytes: Uint8Array): Promise<Meldung> {
  const json = await datenAuslesen(bytes);
  if (!json) {
    throw new Error('Diese PDF enthält keine Meldungsdaten. Nur PDFs aus der App „Meldung“ lassen sich so übernehmen – andere Dateien über „📎 Anlage“ anhängen.');
  }
  const m = meldungLesen(json);
  if (!m.h) throw new Error('Diese Meldung ist ein Entwurf (nicht abgesendet) und wird nicht übernommen.');
  return m;
}

const einzeilig = (t: string): string =>
  t
    .split('\n')
    .map((z) => z.trim())
    .filter(Boolean)
    .join(', ');

/**
 * Name der Anlage – aus den Meldungsdaten statt aus dem (beim Weiterschicken oft geänderten) Dateinamen,
 * damit eine schon übernommene Meldung wiedererkannt wird. Wie in der App „Meldung“: Meldung_Nr12_131534DEZ26.pdf
 */
export function anlageName(m: Meldung): string {
  const zeit = m.abfassung || m.ausgang || m.eingang;
  const teile = ['Meldung', m.nr ? `Nr${m.nr}` : '', zeit ? taktisch(zeit) : ''].filter(Boolean);
  return teile.join('_').replace(/[^\p{L}\p{N}_.-]+/gu, '-') + '.pdf';
}

/** Vorschlag für den ETB-Eintrag */
export function eintragVorschlag(m: Meldung): { text: string; bem: string } {
  const zeit = m.eingang ? `Eingang ${taktisch(m.eingang)}` : m.ausgang ? `Ausgang ${taktisch(m.ausgang)}` : '';
  const wege = m.wege.map((w) => (w === 'fax' && m.fax ? `Fax ${m.fax}` : (WEG_TEXT[w] ?? w))).join(', ');
  const kopf = ['MELDUNG' + (m.nr ? ` Nr. ${m.nr}` : ''), zeit].filter(Boolean).join(' – ') + (wege ? ` (${wege})` : '');
  const text = [kopf, `Von: ${einzeilig(m.absender)}`, `An: ${einzeilig(m.empfaenger)}`, m.inhalt.trim()].join('\n');
  const bem = [m.verfasser ? `Verfasser: ${m.verfasser}` : '', m.erledigung.trim() ? `Erledigung: ${einzeilig(m.erledigung)}` : '']
    .filter(Boolean)
    .join('; ');
  return { text, bem };
}

/** Adressen, unter denen die App „Meldung“ läuft */
export function meldungHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://meldung.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
