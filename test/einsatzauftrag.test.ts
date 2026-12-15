import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { b64url } from '../src/codec';
import { anlageName, einsatzauftragAusPdf, einsatzauftragHerkunftErlaubt, eintragVorschlag, vergleichen } from '../src/einsatzauftrag';

const A = {
  absender: 'ZTr TZ OV Lehrte',
  einsatz: 'Hochwasser 2026',
  laufendeNummer: '12',
  empfaenger: 'B-Gruppe',
  '1a': 'Pegel steigt',
  auftrag: 'Deich sichern\nund überwachen',
  '3b': 'Sandsackverbau',
  abgesandtAm: '15DEZ26',
  abgesandtUm: '1534',
  abgesandtVon: 'Fm Muster',
  unterschrift: 'Mustermann',
  dienststelle: 'ZTr TZ',
};
const pdf = (...auftraege: unknown[]): Uint8Array => strToU8(`%PDF-1.3\n/Keywords (einsatzauftrag:v1:${b64url(deflateSync(strToU8(JSON.stringify({ v: 1, auftraege }))))})`);

describe('Einsatzauftrag übernehmen (Issue #12)', () => {
  it('liest die Daten aus der PDF und schlägt den Eintrag vor', () => {
    const a = einsatzauftragAusPdf(pdf(A));
    const v = eintragVorschlag(a);
    expect(v.text.split('\n')).toEqual([
      'EINSATZAUFTRAG Nr. 12 – abgesandt 15DEZ26 1534',
      'Einsatz: Hochwasser 2026',
      'Von: ZTr TZ OV Lehrte',
      'An: B-Gruppe',
      'Auftrag: Deich sichern',
      'und überwachen',
      'Einzelaufträge: Sandsackverbau',
    ]);
    expect(v.bem).toBe('Abgesandt von: Fm Muster; Unterschrift: Mustermann, ZTr TZ');
    expect(anlageName(a)).toBe('Einsatzauftrag_Nr12_B-Gruppe_15DEZ26-1534.pdf');
  });

  it('kennzeichnet Übungen', () => {
    expect(eintragVorschlag(einsatzauftragAusPdf(pdf({ auftrag: 'x', uebung: 'ja' }))).text).toBe('EINSATZAUFTRAG (ÜBUNG)\nAuftrag: x');
  });

  it('lehnt fremde, leere, beschädigte und mehrfache PDFs ab', () => {
    expect(() => einsatzauftragAusPdf(strToU8('%PDF-1.3'))).toThrow(/keine Daten/);
    expect(() => einsatzauftragAusPdf(strToU8('%PDF-1.3 einsatzauftrag:v1:abcd'))).toThrow(/beschädigt/);
    expect(() => einsatzauftragAusPdf(pdf({ uebung: 'ja' }))).toThrow(/leer/);
    expect(() => einsatzauftragAusPdf(pdf(A, A))).toThrow(/2 Einsatzaufträge/);
  });

  it('erkennt einen nachträglich geänderten Einsatzauftrag (Issue #13)', () => {
    expect(vergleichen({ ...A }, A)).toBe('gleich');
    expect(vergleichen({ ...A, '1a': 'Pegel fällt' }, A)).toBe('geaendert');
    for (const anders of [{ laufendeNummer: '13' }, { empfaenger: 'ZTr' }, { abgesandtUm: '1600' }]) expect(vergleichen({ ...A, ...anders }, A)).toBe('verschieden');
    // ohne Nr., Empfänger und Absendung zählt nur der gleiche Inhalt
    expect(vergleichen({ auftrag: 'x' }, { auftrag: 'y' })).toBe('verschieden');
  });

  it('nimmt Nachrichten nur von bekannten Adressen an', () => {
    expect(einsatzauftragHerkunftErlaubt('https://einsatzauftrag.tz-lehrte.de')).toBe(true);
    expect(einsatzauftragHerkunftErlaubt('https://boese.example')).toBe(false);
  });
});
