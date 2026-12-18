import { describe, expect, it } from 'vitest';
import { anlageName, bezeichnung, eintragVorschlag, gefaehrdungLesen } from '../src/gefaehrdung';

const g = (id: string, name: string, s: string, t = '') => ({ id, schema: '', name, s, t });
const daten = {
  format: 'tz-gefaehrdung',
  version: 1,
  exportiert: '2026-12-18T10:42:00.000Z',
  beurteilungen: [
    {
      id: 'abc',
      nr: '3',
      einsatzstelle: 'Lagerhalle Industriestr. 5\nLehrte',
      erfasser: 'Muster, Zugführer',
      zeit: '2026-12-18T10:42:00',
      bezug: { id: 'alt', nr: '2' },
      h: 'f'.repeat(64),
      gefahren: [
        g('absturz', 'Absturz', 'mittel', 'Dach'),
        g('einsturz', 'Einsturz', 'hoch'),
        g('elektrizitaet', 'Elektrizität', 'hoch'),
        g('niederschlag', 'Niederschlag', 'gering'),
        g('ertrinken', 'Ertrinken', 'entfaellt'),
        g('brand', 'Brand', ''),
      ],
    },
  ],
};

describe('Gefährdungsbeurteilung aus der App „Gefährdungsbeurteilung“', () => {
  it('bereitet den Eintrag vor', () => {
    const b = gefaehrdungLesen(JSON.stringify(daten));
    expect(eintragVorschlag(b).text.split('\n')).toEqual([
      'GEFÄHRDUNGSBEURTEILUNG Nr. 3 – Gesamt: HOCH',
      'Neubewertung zu Nr. 2',
      'Einsatzstelle: Lagerhalle Industriestr. 5, Lehrte',
      'Hoch: Einsturz, Elektrizität',
      'Mittel: Absturz',
      'Erfasser: Muster, Zugführer',
    ]);
    expect(anlageName(b)).toBe('Gefaehrdungsbeurteilung_Nr3_181042DEZ26.pdf');
    expect(bezeichnung(b)).toBe('Gefährdungsbeurteilung Nr. 3');
  });
  it('Gesamtbewertung ohne hohe Gefahren; Entwurf wird gekennzeichnet', () => {
    const b = structuredClone(daten);
    const x = b.beurteilungen[0]!;
    x.h = '';
    delete (x as { bezug?: unknown }).bezug;
    x.gefahren = [g('wind', 'Wind (-bruch)', 'gering'), g('blitz', 'Blitzgefahr', 'entfaellt')];
    expect(eintragVorschlag(gefaehrdungLesen(JSON.stringify(b))).text.split('\n')[0]).toBe('GEFÄHRDUNGSBEURTEILUNG Nr. 3 – Gesamt: GERING (ENTWURF)');
    x.gefahren = [g('blitz', 'Blitzgefahr', 'entfaellt')];
    expect(eintragVorschlag(gefaehrdungLesen(JSON.stringify(b))).text).toContain('Gesamt: nicht bewertet');
  });
  it('weist fremde Daten ab', () => {
    expect(() => gefaehrdungLesen('{"format":"tz-meldung"}')).toThrow();
    expect(() => gefaehrdungLesen('{"format":"tz-gefaehrdung","beurteilungen":[]}')).toThrow();
    expect(() => gefaehrdungLesen('kaputt')).toThrow();
  });
});
