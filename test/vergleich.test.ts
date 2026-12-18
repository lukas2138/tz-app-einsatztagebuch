import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { einsatzSetzen, eintragen } from '../src/etb';
import { SPALTEN, seitenAufteilen, stueckeBausteine, type Messen } from '../src/layout';
import type { Etb } from '../src/typen';
import { aenderungenMarkieren } from '../src/vergleich';

const fett = (alt: string, neu: string): string[] => aenderungenMarkieren(alt, neu).filter((s) => s.neu).map((s) => s.text);

describe('Korrekturen hervorheben', () => {
  it('markiert geänderte und neue Wörter', () => {
    expect(fett('Abstützen mit 3 Schrägstützen', 'Abstützen mit 4 Schrägstützen')).toEqual(['4']);
    expect(fett('Abfahrt 3 Fz', 'Abfahrt 3 Fz und 1 Anhänger')).toEqual(['und 1 Anhänger']);
    expect(fett('a b c', 'a b c')).toEqual([]);
    expect(fett('', 'ganz neu')).toEqual(['ganz neu']);
  });

  it('setzt den Text unverändert wieder zusammen', () => {
    const neu = 'Zeile eins\nZeile  zwei geändert';
    expect(aenderungenMarkieren('Zeile eins\nZeile zwei', neu).map((s) => s.text).join('')).toBe(neu);
  });

  it('PDF: geänderte Wörter fett, Breite der Spalte eingehalten', async () => {
    const doc = await PDFDocument.create();
    const f = { n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique) };
    const messen: Messen = (t, g, s) => f[s].widthOfTextAtSize(t, g);
    const breite = SPALTEN[3] - SPALTEN[2] - 8;
    const lang = Array.from({ length: 40 }, (_, i) => `Wort${i}`).join(' ');
    const b = stueckeBausteine(aenderungenMarkieren(lang, lang.replace('Wort7', 'GEÄNDERT')), breite, messen);
    expect(b.length).toBeGreaterThan(1);
    for (const z of b) {
      if (z.art !== 'text' || !z.teile) throw new Error('erwartet Textzeile mit Teilen');
      expect(z.teile.reduce((w, [t, s]) => w + messen(t, 9, s), 0)).toBeLessThanOrEqual(breite + 0.01);
    }
    expect(b.flatMap((z) => (z.art === 'text' ? (z.teile ?? []) : [])).filter(([, s]) => s === 'b').map(([t]) => t)).toEqual(['GEÄNDERT']);

    const etb: Etb = { id: 'k', einsatz: '', beginn: '', eintraege: [], erstellt: '' };
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, { text: 'Abstützen mit 3 Schrägstützen' });
    await eintragen(etb, { text: 'Abstützen mit 4 Schrägstützen', bezug: 1 });
    const zeile = seitenAufteilen(etb, messen)[0]?.zeilen[1];
    const teile = zeile?.darstellung.flatMap((z) => (z.art === 'text' && z.teile ? z.teile : []));
    expect(teile?.filter(([, s]) => s === 'b').map(([t]) => t)).toEqual(['4']);
  });
});
