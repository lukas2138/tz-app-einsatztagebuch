import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { lesen, linkFuer } from '../src/codec';
import { alsText, istLeer, leereEinsatzdaten, zeitGueltig, zeileTeilen } from '../src/einsatzdaten';
import { ROLLE, einsatzSetzen, eintragen, naechsteNr } from '../src/etb';
import { pruefen } from '../src/kette';
import { bausteine, type Messen } from '../src/layout';
import { normalisieren, type Etb } from '../src/typen';

const neu = (): Etb => {
  const etb: Etb = { id: 'ed', einsatz: '', beginn: '', eintraege: [], erstellt: '2026-12-18T09:00:00Z' };
  einsatzSetzen(etb, 'Sturmschaden', new Date('2026-12-18T09:00:00Z'));
  return etb;
};

const daten = () => ({
  ...leereEinsatzdaten(),
  alarmierungsweg: 'DME (Funkmeldeempfänger)',
  alarmierungszeitpunkt: '180947dez26',
  anforderer: 'Feuerwehr Lehrte',
  auftrag: 'Giebel sichern',
  fernmeldeverbindung: 'Kanal 307',
});

beforeAll(() => {
  (globalThis as { location?: unknown }).location = { origin: 'https://einsatztagebuch.tz-lehrte.de', pathname: '/' };
});

describe('Einsatzdaten', () => {
  it('prüft die taktische Zeit', () => {
    expect(zeitGueltig('')).toBe(true);
    expect(zeitGueltig('180947DEZ26')).toBe(true);
    expect(zeitGueltig('18 0947 dez26')).toBe(true);
    expect(zeitGueltig('182547DEZ26')).toBe(false);
    expect(zeitGueltig('180947DEC26')).toBe(false);
    expect(zeitGueltig('18.12.26 09:47')).toBe(false);
  });

  it('ohne Einsatzdaten bleibt der erste Eintrag Lfd. Nr. 1', async () => {
    const etb = neu();
    expect(naechsteNr(etb)).toBe(1);
    const e = await eintragen(etb, { text: 'Alarm' });
    expect(e.nr).toBe(1);
    expect(etb.eintraege).toHaveLength(1);
  });

  it('setzt die Einsatzdaten beim ersten Eintragen als Lfd. Nr. 1 an den Anfang', async () => {
    const etb = neu();
    etb.einsatzdaten = daten();
    expect(naechsteNr(etb)).toBe(2);
    const e = await eintragen(etb, { text: 'Eintreffen' }, new Date('2026-12-18T09:52:00Z'));
    expect(e.nr).toBe(2);
    const eins = etb.eintraege[0];
    expect(eins).toMatchObject({ nr: 1, art: 'einsatzdaten', zeit: e.zeit });
    expect(eins?.text.split('\n')).toEqual([
      'Alarmierungsweg: DME (Funkmeldeempfänger)',
      'Alarmierungszeitpunkt: 180947DEZ26',
      'Anforderer: Feuerwehr Lehrte',
      'Auftrag: Giebel sichern',
      'Fernm.-Verb.: Kanal 307',
    ]);
    expect(etb.einsatzdaten).toBeUndefined();
    expect((await pruefen(etb)).ok).toBe(true);
    // danach nur noch als Korrektur änderbar
    const k = await eintragen(etb, { text: 'Ansprechpartner: Hr. Beispiel', bezug: 1 });
    expect(k).toMatchObject({ nr: 3, art: 'korrektur', bezug: 1 });
  });

  it('ungültiger Alarmierungszeitpunkt verhindert das Eintragen', async () => {
    const etb = neu();
    etb.einsatzdaten = { ...daten(), alarmierungszeitpunkt: '18.12. 09:47' };
    await expect(eintragen(etb, { text: 'x' })).rejects.toThrow(/TThhmmMMMJJ/);
    expect(etb.eintraege).toHaveLength(0);
    expect(etb.einsatzdaten).toBeDefined();
  });

  it('gilt auch, wenn der erste Eintrag eine Übergabe ist', async () => {
    const etb = neu();
    etb.einsatzdaten = daten();
    await eintragen(etb, { art: 'uebergabe', text: '', sig: [{ rolle: ROLLE.uebergeben, name: 'A', funktion: '' }] });
    expect(etb.eintraege.map((e) => e.art)).toEqual(['einsatzdaten', 'uebergabe']);
  });

  it('leere Einsatzdaten werden verworfen', () => {
    expect(istLeer({ ...leereEinsatzdaten(), anforderer: '  ' })).toBe(true);
    const etb = normalisieren({ id: 'x', einsatz: 'E', beginn: '', eintraege: [], einsatzdaten: leereEinsatzdaten() });
    expect(etb?.einsatzdaten).toBeUndefined();
  });

  it('Entwurf geht per Link mit', () => {
    const etb = neu();
    etb.einsatzdaten = daten();
    const g = lesen(linkFuer(etb));
    if (g.art !== 'etb') throw new Error('erwartet ETB');
    expect(g.etb.einsatzdaten?.anforderer).toBe('Feuerwehr Lehrte');
  });

  it('PDF: Beschriftung fett, Uhrzeit hhmm fett', async () => {
    const doc = await PDFDocument.create();
    const f = { n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique) };
    const messen: Messen = (t, g, s) => f[s].widthOfTextAtSize(t, g);
    const etb = neu();
    etb.einsatzdaten = daten();
    await eintragen(etb, { text: 'x' });
    const { darstellung } = bausteine(etb.eintraege[0] as Etb['eintraege'][number], [], messen);
    expect(darstellung[0]).toMatchObject({ art: 'text', text: 'EINSATZDATEN', schnitt: 'b' });
    const zeit = darstellung.find((b) => b.art === 'text' && b.text.startsWith('Alarmierungszeitpunkt'));
    expect(zeit && zeit.art === 'text' ? zeit.teile : undefined).toEqual([
      ['Alarmierungszeitpunkt: ', 'b'],
      ['18', 'n'],
      ['0947', 'b'],
      ['DEZ26', 'n'],
    ]);
    expect(zeileTeilen(alsText(daten()).split('\n')[2] ?? '')).toEqual({ label: 'Anforderer:', wert: ' Feuerwehr Lehrte' });
  });
});
