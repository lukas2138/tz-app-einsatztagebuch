import { describe, expect, it } from 'vitest';
import { abstuetzungLesen, anlageName, eintragVorschlag } from '../src/abstuetzung';

const daten = { format: 'tz-abstuetzung', version: 1, erstellt: '2026-12-15T18:30:00', einsatzstelle: 'Hauptstr. 1', art: 'Wand – Strebstütze', titel: 'Strebstützbock 1-fach', ok: true, ausnutzung: 61, kennwerte: [], fehler: [], warnungen: ['Treiblade sichern'] };

describe('Montageplan aus der App „Abstützungen“', () => {
  it('bereitet den Eintrag vor', () => {
    const a = abstuetzungLesen(JSON.stringify(daten));
    expect(eintragVorschlag(a).text.split('\n')).toEqual([
      'ABSTÜTZUNG – Nachweise erfüllt',
      'Einsatzstelle: Hauptstr. 1',
      'Wand – Strebstütze: Strebstützbock 1-fach',
      'Montageplan vom 151830DEZ26, höchste Ausnutzung 61 %',
      'Warnung: Treiblade sichern',
    ]);
    expect(anlageName(a)).toBe('Montageplan_Wand_151830DEZ26_Hauptstr.-1.pdf');
  });
  it('nennt eine nicht nachgewiesene Abstützung in der ersten Zeile – auch wenn die Angabe fehlt', () => {
    for (const ok of [false, undefined, 'ja']) {
      const t = eintragVorschlag(abstuetzungLesen(JSON.stringify({ ...daten, ok, fehler: ['zu schlank'] }))).text;
      expect(t.split('\n')[0]).toBe('ABSTÜTZUNG – NICHT NACHGEWIESEN, SO NICHT BAUEN');
      expect(t).toContain('Fehler: zu schlank');
    }
  });
  it('weist fremde Daten ab', () => {
    expect(() => abstuetzungLesen('{"format":"tz-meldung"}')).toThrow();
    expect(() => abstuetzungLesen('kaputt')).toThrow();
  });
});
