// Übernahme von Einsatzaufträgen aus der App „Einsatzauftrag“ (tz-app-einsatzauftrag, Vordruck Fb Fü 3) – Issue #12.
//
// Jede PDF der App trägt die Eingaben im Metadaten-Eintrag „Keywords“: „einsatzauftrag:v1:“ + base64url(deflate(JSON)),
// JSON = { v: 1, auftraege: [{ Feld: Text }] }. Aus diesen Daten wird ein Eintrag vorbereitet, die PDF selbst wird Anlage.
// Eingetragen wird erst, wenn der Nutzer „Eintragen“ tippt – Einträge bleiben unveränderlich.
//
// Direkte Übergabe auf demselben Gerät (postMessage):
//   App öffnet das ETB mit „#einsatzauftrag-empfang“ → ETB: { art: 'tz-etb-bereit' } an window.opener
//   → App: { art: 'tz-einsatzauftrag', name, pdf } → ETB: { art: 'tz-etb-ergebnis', ok, text }

import { inflateSync, strFromU8 } from 'fflate';
import { vonB64url } from './codec';

/** Ausgefüllte Felder, z. B. laufendeNummer, empfaenger, auftrag, 3a */
export type Einsatzauftrag = Record<string, string>;

/** Liest den Einsatzauftrag aus einer PDF der App „Einsatzauftrag“. */
export function einsatzauftragAusPdf(bytes: Uint8Array): Einsatzauftrag {
  const text = new TextDecoder('latin1').decode(bytes);
  const daten = [...text.matchAll(/einsatzauftrag:v1:([A-Za-z0-9_-]+)/g)].at(-1)?.[1];
  if (!daten) {
    throw new Error(
      'Diese PDF enthält keine Daten eines Einsatzauftrags. Nur unveränderte PDFs aus der App „Einsatzauftrag“ lassen sich so übernehmen – andere Dateien über „📎 Anlage“ anhängen.'
    );
  }
  let liste: unknown;
  try {
    liste = (JSON.parse(strFromU8(inflateSync(vonB64url(daten)))) as { auftraege?: unknown }).auftraege;
  } catch {
    throw new Error('Die Daten des Einsatzauftrags sind beschädigt.');
  }
  if (!Array.isArray(liste) || !liste.length) throw new Error('Die Daten des Einsatzauftrags sind beschädigt.');
  if (liste.length > 1) throw new Error(`Diese PDF enthält ${liste.length} Einsatzaufträge. Bitte jeden Einsatzauftrag einzeln als PDF speichern und übernehmen.`);
  const a: Einsatzauftrag = {};
  for (const [k, w] of Object.entries((liste[0] ?? {}) as Record<string, unknown>)) if (typeof w === 'string' && w.trim()) a[k] = w.trim();
  if (!Object.keys(a).some((k) => k !== 'uebung')) throw new Error('Dieser Einsatzauftrag ist leer und wird nicht übernommen.');
  return a;
}

const einzeilig = (t: string | undefined): string => (t ?? '').split('\n').map((z) => z.trim()).filter(Boolean).join(', ');

export const bezeichnung = (a: Einsatzauftrag): string => `Einsatzauftrag${a.laufendeNummer ? ` Nr. ${einzeilig(a.laufendeNummer)}` : ''}`;

const zeitpunkt = (a: Einsatzauftrag): string => [a.abgesandtAm, a.abgesandtUm].map(einzeilig).filter(Boolean).join(' ');

/** Name der Anlage aus den Daten, z. B. Einsatzauftrag_Nr12_B-Gruppe_15DEZ26-1534.pdf */
export function anlageName(a: Einsatzauftrag): string {
  const sauber = (t: string): string => t.replace(/[^\p{L}\p{N}.-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const nr = sauber(einzeilig(a.laufendeNummer));
  return ['Einsatzauftrag', nr ? `Nr${nr}` : '', sauber(einzeilig(a.empfaenger)), sauber(zeitpunkt(a))].filter(Boolean).join('_') + '.pdf';
}

/**
 * Vergleicht mit einem früher übernommenen Einsatzauftrag (Issue #13):
 *   verschieden – andere Nr., anderer Empfänger oder andere Absendung (oder alle drei leer und Inhalt anders)
 *   geaendert   – diese drei stimmen überein, der übrige Inhalt nicht
 *   gleich      – alles stimmt überein
 */
export function vergleichen(neu: Einsatzauftrag, alt: Einsatzauftrag): 'verschieden' | 'geaendert' | 'gleich' {
  const inhalt = (a: Einsatzauftrag): string => JSON.stringify(Object.entries(a).sort(([x], [y]) => x.localeCompare(y)));
  if (inhalt(neu) === inhalt(alt)) return 'gleich';
  const kenn = (a: Einsatzauftrag): string[] => [einzeilig(a.laufendeNummer), einzeilig(a.empfaenger), zeitpunkt(a)];
  const k = kenn(neu);
  return k.some(Boolean) && k.join('\n') === kenn(alt).join('\n') ? 'geaendert' : 'verschieden';
}

const ABSCHNITTE: readonly [string, string][] = [
  ['auftrag', 'Auftrag'],
  ['3a', 'Schwerpunkt, eigene Absicht'],
  ['3b', 'Einzelaufträge'],
  ['3c', 'Zusammenarbeit, Koordinierung, Zeitangaben, Schutzmaßnahmen'],
];

/** Vorschlag für den ETB-Eintrag: Kopf, Auftrag und Durchführung. Lage, Logistik und Führung stehen in der Anlage. */
export function eintragVorschlag(a: Einsatzauftrag): { text: string; bem: string } {
  const zeit = zeitpunkt(a);
  const uebung = ['ja', 'j', 'x', 'wahr', 'true', '1', 'yes'].includes((a.uebung ?? '').toLowerCase());
  const zeilen = [bezeichnung(a).replace('Einsatzauftrag', 'EINSATZAUFTRAG') + (uebung ? ' (ÜBUNG)' : '') + (zeit ? ` – abgesandt ${zeit}` : '')];
  if (a.einsatz) zeilen.push(`Einsatz: ${einzeilig(a.einsatz)}`);
  if (a.absender) zeilen.push(`Von: ${einzeilig(a.absender)}`);
  if (a.empfaenger) zeilen.push(`An: ${einzeilig(a.empfaenger)}`);
  for (const [k, titel] of ABSCHNITTE) if (a[k]) zeilen.push(`${titel}: ${a[k]}`);
  const bem = [
    a.abgesandtVon ? `Abgesandt von: ${einzeilig(a.abgesandtVon)}` : '',
    a.unterschrift ? `Unterschrift: ${[a.unterschrift, a.dienststelle].map(einzeilig).filter(Boolean).join(', ')}` : '',
  ];
  return { text: zeilen.join('\n'), bem: bem.filter(Boolean).join('; ') };
}

/** Adressen, unter denen die App „Einsatzauftrag“ läuft */
export function einsatzauftragHerkunftErlaubt(origin: string): boolean {
  if (origin === 'https://einsatzauftrag.tz-lehrte.de' || origin === 'https://lukas2138.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
