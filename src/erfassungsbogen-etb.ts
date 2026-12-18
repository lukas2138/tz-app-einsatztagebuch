// Erfassungsbogen (erfassungsbogen.app) als Eintrag übernehmen – Issue #17.
// Aus der PDF wird ein Eintrag vorbereitet („Eintreffen …“ mit Stärke und Fahrzeugen), die vollständige PDF wird Anlage.
// Eingetragen wird erst, wenn der Nutzer „Eintragen“ tippt – Einträge bleiben unveränderlich.

import { EEB_DATEI, bogenLesen, bogenName, staerkeText, type Bogen } from './erfassungsbogen';
import { datenAuslesen } from './pdfdaten';
import { taktisch } from './zeit';

/** Liest den Erfassungsbogen aus der PDF; wirft, wenn die PDF keinen enthält. */
export async function erfassungsbogenAusPdf(bytes: Uint8Array): Promise<Bogen> {
  // Eine beschädigte PDF zählt wie eine PDF ohne Erfassungsbogen
  const json = await datenAuslesen(bytes, EEB_DATEI).catch(() => null);
  if (!json) {
    throw new Error(
      'Diese PDF enthält keinen Erfassungsbogen. Nur PDFs von erfassungsbogen.app lassen sich so übernehmen – andere Dateien über „📎 Anlage“ anhängen.'
    );
  }
  return bogenLesen(json);
}

/** Text des Eintrags, z. B. „Eintreffen FGr N OV Lehrte, Stärke 0/1/8=9“ mit den Fahrzeugen darunter */
export function eintragVorschlag(b: Bogen): { text: string; bem: string } {
  const zeilen = [`Eintreffen ${bogenName(b)}${b.uebung ? ' (ÜBUNG)' : ''}, Stärke ${staerkeText(b.st)}`];
  if (b.fahrzeuge.length) zeilen.push('Fahrzeuge:', ...b.fahrzeuge.map((f) => `– ${f}`));
  return { text: zeilen.join('\n'), bem: '' };
}

/** Name der Anlage, z. B. Erfassungsbogen_FGr-N_OV-Lehrte_181042DEZ26.pdf */
export function anlageName(b: Bogen): string {
  const sauber = (t: string): string => t.replace(/[^\p{L}\p{N}.-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return ['Erfassungsbogen', sauber(b.einheit), sauber(b.herkunft), b.stand ? taktisch(b.stand) : ''].filter(Boolean).join('_') + '.pdf';
}
