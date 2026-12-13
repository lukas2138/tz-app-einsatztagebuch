import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { anlageName, atemschutzAusPdf, atemschutzHerkunftErlaubt, eintragVorschlag } from '../src/atemschutz';
import { PDF_DATEN_ATEMSCHUTZ, datenEinbetten } from '../src/pdfdaten';

const zeit = (hhmm: string): string => new Date(`2019-10-12T${hhmm}:00`).toISOString();
const U = {
  id: 'u1',
  datum: '2019-10-12',
  einsatzstelle: 'Reeperbahn 142, Hamburg',
  verantwortlich: 'GrFü B',
  abgeschlossen: zeit('14:50'),
  h: 'ab'.repeat(32),
  trupps: [
    {
      art: 'trupp',
      funkruf: 'Atemschutztrupp 1',
      personen: [{ name: 'Maja Mustermann', ov: 'MS', pa: '' }, { name: 'Max Musterfrau', ov: 'MS', pa: '' }, {}, {}],
      m: { start: { druck: '300', zeit: zeit('14:15') }, anschluss: { druck: '300', zeit: zeit('14:15') }, ende: { druck: '80', zeit: zeit('14:42') } },
    },
    { art: 'sicherheit', funkruf: 'Sicherheitstrupp 1', personen: [{ name: 'Florian Meyer' }, { name: 'Franziska Müller' }] },
  ],
};
const daten = (u: unknown): string => JSON.stringify({ format: 'tz-atemschutz', version: 1, ueberwachungen: [u] });

async function pdfMit(json?: string, name = PDF_DATEN_ATEMSCHUTZ): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (json) await datenEinbetten(doc, json, new Date('2019-10-12T14:50:00Z'), name);
  return doc.save();
}

describe('Atemschutzüberwachung übernehmen (Issue #10)', () => {
  it('liest die Überwachung aus der PDF und schlägt den Eintrag vor', async () => {
    const a = await atemschutzAusPdf(await pdfMit(daten(U)));
    const v = eintragVorschlag(a);
    expect(v.text.split('\n')).toEqual([
      'ATEMSCHUTZÜBERWACHUNG – abgeschlossen 121450OKT19',
      'Einsatzstelle: Reeperbahn 142, Hamburg',
      'Verantwortlich: GrFü B',
      '1. Trupp „Atemschutztrupp 1“: Maja Mustermann (MS), Max Musterfrau (MS) – Anschließen 1415 (300 bar), Ende 1442 (80 bar)',
      'Sicherheitstrupp „Sicherheitstrupp 1“: Florian Meyer, Franziska Müller – nicht angeschlossen',
    ]);
    expect(v.bem).toBe('');
    expect(anlageName(a)).toBe('Atemschutzueberwachung_12OKT19_Reeperbahn-142-Hamburg.pdf');
  });

  it('lehnt laufende Überwachungen, fremde PDFs und Meldungen ab', async () => {
    await expect(atemschutzAusPdf(await pdfMit(daten({ ...U, h: '' })))).rejects.toThrow(/nicht abgeschlossen/);
    await expect(atemschutzAusPdf(await pdfMit())).rejects.toThrow(/keine Daten/);
    await expect(atemschutzAusPdf(await pdfMit('{"format":"tz-meldung","meldungen":[{}]}', 'tz-meldung.json'))).rejects.toThrow(/keine Daten/);
  });

  it('nimmt Nachrichten nur von bekannten Adressen an', () => {
    expect(atemschutzHerkunftErlaubt('https://atemschutzueberwachung.tz-lehrte.de')).toBe(true);
    expect(atemschutzHerkunftErlaubt('http://localhost:5173')).toBe(true);
    expect(atemschutzHerkunftErlaubt('https://boese.example')).toBe(false);
  });
});
