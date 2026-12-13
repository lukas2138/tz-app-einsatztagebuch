import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { anlageName, eintragVorschlag, meldungAusPdf, meldungHerkunftErlaubt, meldungLesen } from '../src/meldung';
import { datenEinbetten } from '../src/pdfdaten';

const daten = (m: Record<string, unknown>): string => JSON.stringify({ format: 'tz-meldung', version: 1, meldungen: [m] });
const MELDUNG = {
  id: 'x1',
  nr: '12',
  wege: ['funk', 'fax'],
  fax: '05132 8888',
  absender: 'Zugführer\nTZ Lehrte',
  empfaenger: 'Einsatzleitung',
  ausgang: '2026-12-13T14:34:00.000Z',
  eingang: '',
  inhalt: 'WO: Bahnhofstraße 12\nWAS: Dach abgedeckt',
  verfasser: 'Muster',
  abfassung: '2026-12-13T14:34:00.000Z',
  erledigung: '',
  h: 'ab'.repeat(32),
};

async function pdfMit(json?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (json) await datenEinbetten(doc, json, new Date('2026-12-13T14:34:00Z'));
  return doc.save();
}

describe('Meldung übernehmen (Issue #9)', () => {
  it('liest die Meldung aus der PDF', async () => {
    const m = await meldungAusPdf(await pdfMit(daten(MELDUNG)));
    expect(m.nr).toBe('12');
    expect(m.wege).toEqual(['funk', 'fax']);
  });

  it('lehnt PDFs ohne Meldungsdaten und Entwürfe ab', async () => {
    await expect(meldungAusPdf(await pdfMit())).rejects.toThrow('keine Meldungsdaten');
    await expect(meldungAusPdf(await pdfMit(daten({ ...MELDUNG, h: '' })))).rejects.toThrow('Entwurf');
    expect(() => meldungLesen('{"format":"tz-einsatztagebuch"}')).toThrow();
  });

  it('Vorschlag für den Eintrag', () => {
    const v = eintragVorschlag(meldungLesen(daten(MELDUNG)));
    const [kopf, von, an, ...rest] = v.text.split('\n');
    expect(kopf).toMatch(/^MELDUNG Nr\. 12 – Ausgang 13\d{4}DEZ26 \(Funk, Fax 05132 8888\)$/);
    expect(von).toBe('Von: Zugführer, TZ Lehrte');
    expect(an).toBe('An: Einsatzleitung');
    expect(rest.join('\n')).toBe(MELDUNG.inhalt);
    expect(v.bem).toBe('Verfasser: Muster');
    const e = eintragVorschlag(meldungLesen(daten({ ...MELDUNG, eingang: '2026-12-13T14:40:00.000Z', erledigung: 'erl.' })));
    expect(e.text).toMatch(/^MELDUNG Nr\. 12 – Eingang /);
    expect(e.bem).toBe('Verfasser: Muster; Erledigung: erl.');
  });

  it('Anlagenname aus den Meldungsdaten', () => {
    expect(anlageName(meldungLesen(daten({ ...MELDUNG, nr: '7/1' })))).toMatch(/^Meldung_Nr7-1_13\d{4}DEZ26\.pdf$/);
  });

  it('nimmt Übergaben nur von bekannten Adressen an', () => {
    expect(meldungHerkunftErlaubt('https://meldung.tz-lehrte.de')).toBe(true);
    expect(meldungHerkunftErlaubt('https://lukas2138.github.io')).toBe(true);
    expect(meldungHerkunftErlaubt('http://localhost:5173')).toBe(true);
    expect(meldungHerkunftErlaubt('https://boese.example')).toBe(false);
  });
});

describe('Zustellung an einen offenen Tab (Issue #11)', () => {
  it('wählt den sichtbaren bzw. zuletzt genutzten Tab', async () => {
    const { tabWaehlen } = await import('../src/kanal');
    const t = (tab: string, aktiv: number, sichtbar: boolean) => ({ tab, einsatz: '', aktiv, sichtbar });
    expect(tabWaehlen([t('a', 5, false), t('b', 9, false)])?.tab).toBe('b');
    expect(tabWaehlen([t('a', 5, true), t('b', 9, false)])?.tab).toBe('a');
    expect(tabWaehlen([])).toBeUndefined();
  });
});
