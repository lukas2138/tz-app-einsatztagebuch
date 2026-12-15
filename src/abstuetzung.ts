// Übernahme von Montageplänen aus der App „Abstützungen“ (tz-app-abstuetzen) – Issue #14.
//
// Die PDF trägt die Eckdaten als eingebettete Datei „tz-abstuetzung.json“ (Format „tz-abstuetzung“).
// Aus ihnen wird ein Eintrag vorbereitet, die PDF selbst wird Anlage. Eingetragen wird erst mit „Eintragen“.
// Ob die Abstützung nachgewiesen ist, steht immer in der ersten Zeile.

import { PDF_DATEN_ABSTUETZUNG, datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

export interface Abstuetzung {
  erstellt: string;
  einsatzstelle: string;
  art: string;
  titel: string;
  /** alle Nachweise erfüllt */
  ok: boolean;
  /** höchste Ausnutzung in %, null = nicht bestimmbar */
  ausnutzung: number | null;
  kennwerte: { name: string; wert: string }[];
  fehler: string[];
  warnungen: string[];
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const texte = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

export function abstuetzungLesen(json: string): Abstuetzung {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten der Abstützung sind beschädigt.');
  }
  const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  if (r.format !== 'tz-abstuetzung' || !str(r.titel)) throw new Error('Kein Montageplan aus der App „Abstützungen“.');
  return {
    erstellt: str(r.erstellt),
    einsatzstelle: str(r.einsatzstelle),
    art: str(r.art),
    titel: str(r.titel),
    ok: r.ok === true,
    ausnutzung: typeof r.ausnutzung === 'number' && Number.isFinite(r.ausnutzung) ? r.ausnutzung : null,
    kennwerte: (Array.isArray(r.kennwerte) ? r.kennwerte : []).map((k) => ({ name: str((k as Record<string, unknown> | null)?.name), wert: str((k as Record<string, unknown> | null)?.wert) })),
    fehler: texte(r.fehler),
    warnungen: texte(r.warnungen),
  };
}

export async function abstuetzungAusPdf(bytes: Uint8Array): Promise<Abstuetzung> {
  const json = await datenAuslesen(bytes, PDF_DATEN_ABSTUETZUNG);
  if (!json) throw new Error('Diese PDF enthält keine Daten aus der App „Abstützungen“. Andere Dateien über „📎 Anlage“ anhängen.');
  return abstuetzungLesen(json);
}

/** Montageplan_Kreuzholzstapel_151830DEZ26_Einsatzstelle.pdf – mit Abstützart, damit verschiedene Pläne unterscheidbar sind */
export function anlageName(a: Abstuetzung): string {
  const teile = ['Montageplan', a.art.split(/[ /]/)[0] ?? '', a.erstellt ? taktisch(a.erstellt) : '', a.einsatzstelle.trim().slice(0, 40)].filter(Boolean);
  return teile.join('_').replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/[-.]+$/, '') + '.pdf';
}

export function eintragVorschlag(a: Abstuetzung): { text: string; bem: string } {
  const zeilen = [
    `ABSTÜTZUNG – ${a.ok ? 'Nachweise erfüllt' : 'NICHT NACHGEWIESEN, SO NICHT BAUEN'}`,
    a.einsatzstelle.trim() ? `Einsatzstelle: ${a.einsatzstelle.trim()}` : '',
    [a.art, a.titel].filter(Boolean).join(': '),
    a.erstellt ? `Montageplan vom ${taktisch(a.erstellt)}${a.ausnutzung === null ? '' : `, höchste Ausnutzung ${a.ausnutzung} %`}` : '',
    ...a.fehler.map((f) => `Fehler: ${f}`),
    ...a.warnungen.map((w) => `Warnung: ${w}`),
  ];
  return { text: zeilen.filter(Boolean).join('\n'), bem: '' };
}

/** Adressen, unter denen die App „Abstützungen“ läuft */
export function abstuetzungHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://abstuetzen.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
