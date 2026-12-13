// Prüfkette: Jeder Eintrag trägt eine SHA-256-Prüfsumme über die Prüfsumme des vorigen Eintrags
// und seinen eigenen Inhalt. Wird ein gespeicherter Eintrag nachträglich (außerhalb der App)
// verändert, gelöscht oder umsortiert, passt die Kette nicht mehr – die App zeigt das an.
// Anlagen und Unterschriftsbilder gehen über ihre eigene Prüfsumme ein, damit die Kette
// auch dann prüfbar bleibt, wenn sie (z. B. per QR-Code) ohne diese Inhalte weitergegeben wird.

import type { Eintrag, Etb } from './typen';

const hex = (buf: ArrayBuffer): string =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(daten: string | Uint8Array | ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Diese Umgebung bietet keine Prüfsummen (nur über https nutzbar).');
  const bytes = typeof daten === 'string' ? new TextEncoder().encode(daten) : daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

/**
 * Anfang der Kette: bindet Einsatz und Beginn – beides ist nach dem ersten Eintrag fest.
 * (Die Kennung gehört bewusst nicht dazu: eine auf einem anderen Gerät abweichend
 * weitergeführte Fassung wird unter neuer Kennung abgelegt und bleibt prüfbar.)
 */
export function anker(etb: Pick<Etb, 'einsatz' | 'beginn'>): Promise<string> {
  return sha256(JSON.stringify(['tz-etb-1', etb.einsatz, etb.beginn]));
}

/** Inhalt, über den die Prüfsumme gebildet wird (ohne die Prüfsumme selbst und ohne Bilddaten). */
function inhalt(vorher: string, e: Omit<Eintrag, 'h'>): string {
  return JSON.stringify([
    vorher,
    e.nr,
    e.zeit,
    e.art,
    e.text,
    e.bem,
    e.bezug ?? null,
    e.anlagen.map((a) => [a.name, a.typ, a.groesse, a.h]),
    e.sig.map((s) => [s.rolle, s.name, s.funktion, s.bildH ?? null]),
  ]);
}

export function pruefsumme(vorher: string, e: Omit<Eintrag, 'h'>): Promise<string> {
  return sha256(inhalt(vorher, e));
}

export interface Pruefergebnis {
  ok: boolean;
  /** erste Lfd. Nr., ab der die Kette nicht mehr stimmt */
  fehlerAb?: number;
  grund?: string;
}

export async function pruefen(etb: Etb): Promise<Pruefergebnis> {
  let vorher = await anker(etb);
  for (const [i, e] of etb.eintraege.entries()) {
    if (e.nr !== i + 1) return { ok: false, fehlerAb: e.nr, grund: 'Nummerierung unterbrochen' };
    if ((await pruefsumme(vorher, e)) !== e.h) return { ok: false, fehlerAb: e.nr, grund: 'Inhalt verändert' };
    for (const s of e.sig) {
      if (s.bild && s.bildH && (await sha256(s.bild)) !== s.bildH) {
        return { ok: false, fehlerAb: e.nr, grund: 'Unterschrift verändert' };
      }
    }
    vorher = e.h;
  }
  return { ok: true };
}
