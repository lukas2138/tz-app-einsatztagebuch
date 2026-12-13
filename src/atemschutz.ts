// Übernahme von Atemschutzüberwachungen aus der App „Atemschutzüberwachung“ (tz-app-atemschutzueberwachung,
// Formblatt nach Anlage 5 zur THW-DV 7) – Issue #10.
//
// Jede PDF der App trägt die Überwachung als eingebettete Datei „tz-atemschutz.json“ (Format „tz-atemschutz“).
// Aus diesen Daten wird ein Eintrag vorbereitet (Darstellung der Ereignisse), die PDF selbst wird Anlage.
// Eingetragen wird erst, wenn der Nutzer „Eintragen“ tippt – Einträge bleiben unveränderlich.
//
// Direkte Übergabe auf demselben Gerät (postMessage):
//   App öffnet das ETB mit „#atemschutz-empfang“ → ETB: { art: 'tz-etb-bereit' } an window.opener
//   → App: { art: 'tz-atemschutz', name, pdf } → ETB: { art: 'tz-etb-ergebnis', ok, text }

import { PDF_DATEN_ATEMSCHUTZ, datenAuslesen } from './pdfdaten';
import { datumTaktisch, taktisch, uhrzeit } from './zeit';

type Punkt = 'start' | 'anschluss' | 'drittel1' | 'drittel2' | 'ende';

export interface AsTrupp {
  art: 'trupp' | 'sicherheit';
  funkruf: string;
  personen: { name: string; ov: string; pa: string }[];
  m: Record<Punkt, { druck: string; zeit: string }>;
  ziel: string;
  rueckzug: string;
}

export interface Atemschutz {
  datum: string;
  einsatzstelle: string;
  verantwortlich: string;
  trupps: AsTrupp[];
  abgeschlossen: string;
  /** Prüfsumme; leer = laufende (nicht abgeschlossene) Überwachung */
  h: string;
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** Liest die Überwachung aus dem Inhalt von „tz-atemschutz.json“. */
export function atemschutzLesen(json: string): Atemschutz {
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    throw new Error('Die Daten der Atemschutzüberwachung sind beschädigt.');
  }
  const r = obj(o);
  const u = Array.isArray(r.ueberwachungen) ? obj(r.ueberwachungen[0]) : null;
  if (r.format !== 'tz-atemschutz' || !u) throw new Error('Keine Überwachung aus der App „Atemschutzüberwachung“.');
  const punkte: Punkt[] = ['start', 'anschluss', 'drittel1', 'drittel2', 'ende'];
  return {
    datum: str(u.datum),
    einsatzstelle: str(u.einsatzstelle),
    verantwortlich: str(u.verantwortlich),
    abgeschlossen: str(u.abgeschlossen),
    h: str(u.h),
    trupps: (Array.isArray(u.trupps) ? u.trupps : []).map((tr) => {
      const t = obj(tr);
      const m = obj(t.m);
      return {
        art: t.art === 'sicherheit' ? 'sicherheit' : 'trupp',
        funkruf: str(t.funkruf),
        personen: (Array.isArray(t.personen) ? t.personen : []).map((p) => ({ name: str(obj(p).name), ov: str(obj(p).ov), pa: str(obj(p).pa) })),
        m: Object.fromEntries(punkte.map((p) => [p, { druck: str(obj(m[p]).druck), zeit: str(obj(m[p]).zeit) }])) as AsTrupp['m'],
        ziel: str(t.ziel),
        rueckzug: str(t.rueckzug),
      };
    }),
  };
}

/** Liest die Überwachung aus einer PDF der App „Atemschutzüberwachung“. */
export async function atemschutzAusPdf(bytes: Uint8Array): Promise<Atemschutz> {
  const json = await datenAuslesen(bytes, PDF_DATEN_ATEMSCHUTZ);
  if (!json) {
    throw new Error(
      'Diese PDF enthält keine Daten einer Atemschutzüberwachung. Nur PDFs aus der App „Atemschutzüberwachung“ lassen sich so übernehmen – andere Dateien über „📎 Anlage“ anhängen.'
    );
  }
  const a = atemschutzLesen(json);
  if (!a.h) throw new Error('Diese Atemschutzüberwachung ist noch nicht abgeschlossen und wird nicht übernommen.');
  return a;
}

const datumText = (d: string): string => (d ? datumTaktisch(new Date(d + 'T12:00')) : '');

/** Name der Anlage aus den Daten – wie in der App: Atemschutzueberwachung_13DEZ26_Einsatzstelle.pdf */
export function anlageName(a: Atemschutz): string {
  const ort = (a.einsatzstelle.split('\n')[0] ?? '').trim().slice(0, 40);
  const teile = ['Atemschutzueberwachung', datumText(a.datum), ort].filter(Boolean);
  return teile.join('_').replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/-+$/, '') + '.pdf';
}

/** „1. Trupp“ …, „Sicherheitstrupp“, „2. Sicherheitstrupp“ – wie in der App */
function truppName(a: Atemschutz, i: number): string {
  const t = a.trupps[i];
  if (!t) return '';
  const n = a.trupps.slice(0, i + 1).filter((x) => x.art === t.art).length;
  if (t.art === 'sicherheit') return n > 1 ? `${n}. Sicherheitstrupp` : 'Sicherheitstrupp';
  return `${n}. Trupp`;
}

const messung = (name: string, x: { druck: string; zeit: string }): string =>
  x.zeit ? `${name} ${uhrzeit(x.zeit)}${x.druck ? ` (${x.druck} bar)` : ''}` : '';

/** Vorschlag für den ETB-Eintrag */
export function eintragVorschlag(a: Atemschutz): { text: string; bem: string } {
  const zeilen = [
    `ATEMSCHUTZÜBERWACHUNG${a.abgeschlossen ? ` – abgeschlossen ${taktisch(a.abgeschlossen)}` : ''}`,
    `Einsatzstelle: ${a.einsatzstelle.replace(/\s*\n\s*/g, ', ')}`,
    `Verantwortlich: ${a.verantwortlich}`,
  ];
  a.trupps.forEach((t, i) => {
    const personen = t.personen
      .filter((p) => p.name.trim())
      .map((p) => (p.ov.trim() ? `${p.name.trim()} (${p.ov.trim()})` : p.name.trim()))
      .join(', ');
    const kopf = `${truppName(a, i)}${t.funkruf.trim() ? ` „${t.funkruf.trim()}“` : ''}`;
    const zeiten = [messung('Anschließen', t.m.anschluss), messung('Ende', t.m.ende)].filter(Boolean).join(', ');
    zeilen.push(`${kopf}${personen ? `: ${personen}` : ''} – ${zeiten || 'nicht angeschlossen'}`);
  });
  return { text: zeilen.join('\n'), bem: '' };
}

/** Adressen, unter denen die App „Atemschutzüberwachung“ läuft */
export function atemschutzHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://atemschutzueberwachung.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
