import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { TeileSammler, lesen, linkFuer, qrInhalte } from '../src/codec';
import { abgeschlossen, einsatzSetzen, eintragen, fuehrendePerson, zusammenfuehren, ROLLE } from '../src/etb';
import { pruefen } from '../src/kette';
import { MIN_ZEILE, TABELLE, hinweise, seiteJeEintrag, seitenAufteilen, type Messen } from '../src/layout';
import type { Etb } from '../src/typen';
import { datumTaktisch, taktisch } from '../src/zeit';

const leer = (): Etb => ({ id: 'test', einsatz: '', beginn: '', eintraege: [], erstellt: '2026-12-13T10:00:00Z' });
const zeit = (s: string): Date => new Date(s);

beforeAll(() => {
  (globalThis as { location?: unknown }).location = { origin: 'https://lukas2138.github.io', pathname: '/tz-app-einsatztagebuch/' };
});

describe('taktische Zeit', () => {
  it('formatiert TThhmmMMMJJ und TTMMMJJ', () => {
    const d = new Date(2026, 11, 13, 15, 4);
    expect(taktisch(d)).toBe('131504DEZ26');
    expect(datumTaktisch(d)).toBe('13DEZ26');
    expect(taktisch(new Date(2027, 2, 1, 0, 0))).toBe('010000MRZ27');
  });
});

describe('Einträge', () => {
  it('setzt Datum beim Ausfüllen von Einsatz, vergibt Lfd. Nr. und sperrt den Einsatz', async () => {
    const etb = leer();
    await expect(eintragen(etb, { text: 'x' })).rejects.toThrow(/Einsatz/);
    einsatzSetzen(etb, 'Sturm Lehrte', zeit('2026-12-13T09:00:00Z'));
    expect(etb.beginn).toBe('2026-12-13T09:00:00.000Z');
    einsatzSetzen(etb, 'Sturm Lehrte Nord', zeit('2026-12-13T09:05:00Z'));
    expect(etb.beginn).toBe('2026-12-13T09:00:00.000Z');
    const a = await eintragen(etb, { text: 'Alarmierung' }, zeit('2026-12-13T09:10:00Z'));
    const b = await eintragen(etb, { text: 'Abfahrt', bem: '3 Fz' }, zeit('2026-12-13T09:20:00Z'));
    expect([a.nr, b.nr]).toEqual([1, 2]);
    expect(() => einsatzSetzen(etb, 'anders')).toThrow();
    expect((await pruefen(etb)).ok).toBe(true);
  });

  it('erkennt nachträgliche Veränderung über die Prüfkette', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, { text: 'eins' });
    await eintragen(etb, { text: 'zwei' });
    const kopie: Etb = structuredClone(etb);
    (kopie.eintraege[0] as { text: string }).text = 'manipuliert';
    expect(await pruefen(kopie)).toMatchObject({ ok: false, fehlerAb: 1 });
    const geloescht: Etb = structuredClone(etb);
    geloescht.eintraege.splice(0, 1);
    expect((await pruefen(geloescht)).ok).toBe(false);
  });

  it('Korrektur ist ein neuer Eintrag mit Verweis, der alte bleibt', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, { text: 'falsch' });
    const k = await eintragen(etb, { text: 'richtig', bezug: 1 });
    expect(k).toMatchObject({ nr: 2, art: 'korrektur', bezug: 1 });
    expect(etb.eintraege[0]?.text).toBe('falsch');
    expect(hinweise(etb).get(1)).toEqual(['korrigiert durch Lfd. Nr. 2']);
    await expect(eintragen(etb, { text: 'x', bezug: 9 })).rejects.toThrow();
  });

  it('Übergabe und Abschluss mit Unterschrift; danach keine Einträge mehr', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, {
      art: 'uebergabe',
      text: '',
      sig: [
        { rolle: ROLLE.uebergeben, name: 'Anna', funktion: 'FüGeh', bild: 'data:image/png;base64,AAAA' },
        { rolle: ROLLE.uebernommen, name: 'Ben', funktion: '' },
      ],
    });
    expect(fuehrendePerson(etb)?.name).toBe('Ben');
    expect(etb.eintraege[0]?.sig[0]?.bildH).toMatch(/^[0-9a-f]{64}$/);
    await eintragen(etb, { art: 'abschluss', text: '', sig: [{ rolle: ROLLE.gefuehrt, name: 'Ben', funktion: '' }] });
    expect(abgeschlossen(etb)).toBe(true);
    await expect(eintragen(etb, { text: 'zu spät' })).rejects.toThrow(/abgeschlossen/);
    expect((await pruefen(etb)).ok).toBe(true);
  });
});

describe('Weitergabe', () => {
  async function beispiel(n: number): Promise<Etb> {
    const etb = leer();
    einsatzSetzen(etb, 'Hochwasser Ortsteil Ahlten – Deichverteidigung');
    for (let i = 0; i < n; i++) await eintragen(etb, { text: `Eintrag ${i + 1}: Sandsäcke an Abschnitt ${i} verbaut, Lage stabil.`, bem: i % 3 ? '' : 'Fm' });
    await eintragen(etb, { art: 'uebergabe', text: '', sig: [{ rolle: ROLLE.uebergeben, name: 'Anna', funktion: '', bild: 'data:image/png;base64,iVBORw0KGgo=' }] });
    return etb;
  }

  it('Link enthält alles außer Anlagen, Prüfkette bleibt gültig', async () => {
    const etb = await beispiel(5);
    const g = lesen(linkFuer(etb));
    if (g.art !== 'etb') throw new Error('erwartet ETB');
    expect(g.etb.eintraege).toHaveLength(6);
    expect(linkFuer(etb).startsWith('https://einsatztagebuch.tz-lehrte.de/#e=')).toBe(true);
    for (const c of qrInhalte(etb)) expect(c.startsWith('https://einsatztagebuch.tz-lehrte.de/#')).toBe(true);
    // ältere Codes mit der GitHub-Adresse bleiben lesbar
    expect(lesen(linkFuer(etb).replace('https://einsatztagebuch.tz-lehrte.de/', 'https://lukas2138.github.io/tz-app-einsatztagebuch/')).art).toBe('etb');
    expect(g.etb.eintraege[5]?.sig[0]?.bild).toBeDefined();
    expect((await pruefen(g.etb)).ok).toBe(true);
  });

  it('QR-Codes werden bei großen ETB aufgeteilt und wieder zusammengesetzt', async () => {
    const etb = await beispiel(60);
    const codes = qrInhalte(etb);
    expect(codes.length).toBeGreaterThan(1);
    for (const c of codes) expect(c.length).toBeLessThanOrEqual(1300);
    const s = new TeileSammler();
    let fertig: Etb | undefined;
    for (const c of [...codes].reverse()) {
      const g = lesen(c);
      if (g.art === 'teil') fertig = s.hinzu(g.teil).etb ?? fertig;
    }
    expect(fertig?.eintraege).toHaveLength(61);
    expect(fertig?.eintraege[60]?.sig[0]?.bild).toBeUndefined();
    expect((await pruefen(fertig as Etb)).ok).toBe(true);
  });

  it('führt Weiterführung auf einem anderen Gerät zusammen', async () => {
    const lokal = await beispiel(2);
    const anderes: Etb = structuredClone(lokal);
    await eintragen(anderes, { text: 'auf Gerät B' });
    const r = zusammenfuehren(structuredClone(lokal), anderes, () => 'neu');
    expect(r.art).toBe('ergaenzt');
    expect(r.etb.eintraege).toHaveLength(4);
    expect(zusammenfuehren(anderes, lokal, () => 'neu').art).toBe('gleich');
    const getrennt: Etb = structuredClone(lokal);
    await eintragen(getrennt, { text: 'auf Gerät A' });
    const r2 = zusammenfuehren(getrennt, anderes, () => 'neu');
    expect(r2.art).toBe('abweichend');
    expect(r2.etb.id).toBe('neu');
    expect((await pruefen(r2.etb)).ok).toBe(true);
  });
});

describe('Seitenaufteilung', () => {
  let messen: Messen;
  beforeAll(async () => {
    const doc = await PDFDocument.create();
    const f = { n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique) };
    messen = (t, g, s) => f[s].widthOfTextAtSize(t, g);
  });

  it('9 kurze Einträge je Seite wie im Vordruck', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    for (let i = 0; i < 20; i++) await eintragen(etb, { text: `kurz ${i}` });
    const seiten = seitenAufteilen(etb, messen);
    expect(seiten.map((s) => s.zeilen.length)).toEqual([9, 9, 2]);
    expect(seiteJeEintrag(seiten).get(10)).toBe(2);
    expect(MIN_ZEILE).toBeCloseTo(65.78, 1);
  });

  it('sehr lange Einträge laufen über mehrere Seiten weiter', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, { text: 'kurz' });
    await eintragen(etb, { text: Array.from({ length: 120 }, (_, i) => `Zeile ${i} mit etwas Text`).join('\n') });
    const seiten = seitenAufteilen(etb, messen);
    expect(seiten.length).toBeGreaterThanOrEqual(3);
    for (const s of seiten) for (const z of s.zeilen) expect(z.y + z.h).toBeLessThanOrEqual(TABELLE.unten + 0.01);
    expect(seiten[1]?.zeilen[0]?.fortsetzung).toBe(true);
  });

  it('lässt keinen beschreibbaren Leerraum zwischen Einträgen (Eintrag läuft auf der nächsten Seite weiter)', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    for (let i = 0; i < 7; i++) await eintragen(etb, { text: `kurz ${i}` });
    await eintragen(etb, { text: Array.from({ length: 16 }, (_, i) => `Zeile ${i}`).join('\n') });
    await eintragen(etb, { text: 'danach' });
    const seiten = seitenAufteilen(etb, messen);
    const s1 = seiten[0];
    const letzte = s1?.zeilen.at(-1);
    expect(letzte?.eintrag.nr).toBe(8);
    expect((letzte?.y ?? 0) + (letzte?.h ?? 0)).toBeCloseTo(TABELLE.unten, 5);
    expect(seiten[1]?.zeilen[0]).toMatchObject({ fortsetzung: true });
    expect(seiten[1]?.zeilen[0]?.eintrag.nr).toBe(8);
    // Seiten vor dem Ende: entweder bis unten gefüllt oder Rest entwertet
    for (const s of seiten.slice(0, -1)) {
      const z = s.zeilen.at(-1);
      const ende = (z?.y ?? 0) + (z?.h ?? 0);
      if (TABELLE.unten - ende > 1) expect(s.entwertetAb).toBeCloseTo(ende, 5);
    }
    // offenes ETB: letzte Seite behält leere Formularzeilen
    expect(seiten.at(-1)?.entwertetAb).toBeUndefined();
  });

  it('entwertet nach dem Abschluss alle leeren Zeilen der letzten Seite', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    await eintragen(etb, { text: 'eins' });
    await eintragen(etb, { art: 'abschluss', text: '', sig: [{ rolle: ROLLE.gefuehrt, name: 'Anna', funktion: '' }] });
    const s = seitenAufteilen(etb, messen).at(-1);
    const z = s?.zeilen.at(-1);
    expect(s?.entwertetAb).toBeCloseTo((z?.y ?? 0) + (z?.h ?? 0), 5);
  });

  it('Unterschriftsblock wird nicht geteilt; der Rest der Seite wird entwertet', async () => {
    const etb = leer();
    einsatzSetzen(etb, 'Test');
    for (let i = 0; i < 8; i++) await eintragen(etb, { text: `kurz ${i}` });
    await eintragen(etb, { art: 'uebergabe', text: '', sig: [{ rolle: ROLLE.uebergeben, name: 'A', funktion: '' }, { rolle: ROLLE.uebernommen, name: 'B', funktion: '' }] });
    const seiten = seitenAufteilen(etb, messen);
    for (const s of seiten) for (const z of s.zeilen) expect(z.darstellung.length + z.bemerkungen.length).toBeGreaterThan(0);
    const s1 = seiten[0];
    const z = s1?.zeilen.at(-1);
    const ende = (z?.y ?? 0) + (z?.h ?? 0);
    if (TABELLE.unten - ende > 1) expect(s1?.entwertetAb).toBeCloseTo(ende, 5);
  });
});
