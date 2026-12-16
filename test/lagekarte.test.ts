import { describe, expect, it } from 'vitest';
import { anlageName, eintragVorschlag, lagekarteLesen } from '../src/lagekarte';

const lage = {
  einsatz: 'Sturm Lehrte', uebung: true, geaendert: '2026-12-16T15:34:00', wetter: { text: '4 °C, Regen' },
  kraefte: { einheiten: [{ spalte: 'e', st: ['1', '1', '2'] }, { spalte: 'e', st: ['', '2', '7'] }, { spalte: 'm', st: ['0', '2', '7'] }] },
  konten: [{ konto: { nr: '10', st: 'Testallee 8' } }, { konto: { nr: '2', st: 'Beispielweg 3\nKeller' } }],
};
const json = (l: unknown): string => JSON.stringify({ format: 'tz-lagekarte', version: 1, lagen: [l] });

describe('Zwischenstand aus der App „Lagekarte“', () => {
  it('bereitet den Eintrag vor, Stärke nur von der Einsatzstelle', () => {
    const l = lagekarteLesen(json(lage));
    expect(eintragVorschlag(l).text.split('\n')).toEqual([
      'LAGEKARTE (ÜBUNG) – Stand 161534DEZ26',
      'Einsatz: Sturm Lehrte',
      'Stärke an der Einsatzstelle: 1/3/9=13',
      'Schadenkonto 2: Beispielweg 3, Keller',
      'Schadenkonto 10: Testallee 8',
      'Wetter: 4 °C, Regen',
    ]);
    expect(anlageName(l)).toBe('Lagekarte_Sturm-Lehrte_161534DEZ26.pdf');
  });
  it('kommt mit einer fast leeren Lage zurecht', () => {
    const l = lagekarteLesen(json({ geaendert: '2026-12-16T15:34:00' }));
    expect(eintragVorschlag(l).text).toBe('LAGEKARTE – Stand 161534DEZ26');
  });
  it('lehnt anderes ab', () => {
    for (const s of ['kaputt', '{"format":"tz-meldung"}', 'null', '{"format":"tz-lagekarte","lagen":[]}']) expect(() => lagekarteLesen(s)).toThrow();
  });
});
