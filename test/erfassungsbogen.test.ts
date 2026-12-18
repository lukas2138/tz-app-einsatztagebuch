// Erfassungsbogen von erfassungsbogen.app lesen (Issue #17). Die PDF unter test/daten ist ein Übungsbogen der App (erfundene Personen).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bogenLesen, bogenName, staerkeText } from '../src/erfassungsbogen';
import { anlageName, eintragVorschlag, erfassungsbogenAusPdf } from '../src/erfassungsbogen-etb';

const pdf = (): Uint8Array => new Uint8Array(readFileSync(resolve(import.meta.dirname, 'daten/erfassungsbogen-uebung-fgr-n.pdf')));

const thw = (ergaenzt: Record<string, unknown> = {}): string =>
  JSON.stringify({
    schemaVersion: 13,
    stand: 3532741,
    einheit: { organisation: 1, einheitsTyp: { code: 4 }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Lehrte', kurz: 'OLEH' }] },
    einsatz: { zeitraumVon: 2453, zeitraumBis: 2453, ortAuftrag: 'Übung' },
    personalErfassung: 1,
    personal: [],
    staerkeManuell: { fuehrer: 0, unterfuehrer: 2, mannschaft: 7, gesamt: 9 },
    fahrzeuge: [],
    ...ergaenzt,
  });

describe('Erfassungsbogen', () => {
  it('liest die PDF der App und bereitet den Eintrag vor', async () => {
    const b = await erfassungsbogenAusPdf(pdf());
    expect(bogenName(b)).toBe('FGr N OV Lehrte');
    expect(b.uebung).toBe(true);
    expect(b.thwTyp).toBe(16);
    const v = eintragVorschlag(b);
    expect(v.text.split('\n')).toEqual([
      'Eintreffen FGr N OV Lehrte (ÜBUNG), Stärke 0/2/7=9',
      'Fahrzeuge:',
      '– MzGW, Heros Lehrte 24/55, THW-64404',
      '– Gabelstapler, auf LKW verlastet',
      '– Anh Plattform, THW-64405',
      '– Anh NEA mittel, THW-64406',
    ]);
    expect(anlageName(b)).toMatch(/^Erfassungsbogen_FGr-N_OV-Lehrte_\d{6}[A-Z]{3}\d{2}\.pdf$/);
  });

  it('lehnt PDFs ohne Erfassungsbogen ab', async () => {
    const leer = new TextEncoder().encode('%PDF-1.4\n%%EOF');
    await expect(erfassungsbogenAusPdf(leer)).rejects.toThrow(/keinen Erfassungsbogen/);
    expect(() => bogenLesen('kein json')).toThrow(/beschädigt/);
    expect(() => bogenLesen('{"a":1}')).toThrow(/beschädigt/);
  });

  it('nimmt die von Hand erfasste Stärke und schreibt sie als F/UF/H=Gesamt', () => {
    const b = bogenLesen(thw());
    expect(staerkeText(b.st)).toBe('0/2/7=9');
    expect(eintragVorschlag(b).text).toBe('Eintreffen B OV Lehrte, Stärke 0/2/7=9');
  });

  it('zählt die Stärke aus dem Personal nach Stärkerolle', () => {
    const p = (staerkeRolle: number) => ({ staerkeRolle, vorname: 'A', nachname: 'B', funktionen: [] });
    const b = bogenLesen(thw({ staerkeManuell: undefined, personal: [p(2), p(1), p(1), p(0), p(0), p(0)] }));
    expect(staerkeText(b.st)).toBe('1/2/3=6');
  });

  it('schreibt Funkrufnamen nach der Großstadtregelung und mit fremdem Ort', () => {
    const fr = (teile: number[], eigen = true, ort?: string) => ({ typ: { code: 4 }, funkrufname: { kennwort: { code: 1 }, eigenerStandort: eigen, ort, teile } });
    const b = bogenLesen(
      thw({
        einheit: { organisation: 1, einheitsTyp: { code: 4 }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Berlin Steglitz-Zehlendorf', kurz: 'OSTZ' }] },
        fahrzeuge: [fr([22, 51]), fr([3, 22, 51]), fr([18, 13], false, 'Oldenburg')],
      })
    );
    expect(b.fahrzeuge).toEqual(['GKW, Heros Berlin 06/22/51', 'GKW, Heros Berlin 03/22/51', 'GKW, Heros Oldenburg 18/13']);
    expect(b.herkunft).toBe('OV Berlin Steglitz-Zehlendorf');
  });

  it('liest Bögen anderer Organisationen mit Freitext', () => {
    const b = bogenLesen(
      thw({
        einheit: { organisation: 2, einheitsTyp: { freitext: 'Löschzug' }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Wardenburg' }] },
        fahrzeuge: [{ typ: { freitext: 'LF 20' }, kennzeichen: 'OL-FW 2041', funkrufname: { kennwort: { code: 2 }, eigenerStandort: true, teile: [11, 48, 1] } }],
      })
    );
    expect(bogenName(b)).toBe('Löschzug Feuerwehr Wardenburg');
    expect(b.fahrzeuge).toEqual(['LF 20, Florian Wardenburg 11/48/1, OL-FW 2041']);
    expect(b.thwTyp).toBeNull();
  });

  it('nennt bei einer Einzelperson die Funktion', () => {
    const b = bogenLesen(
      thw({
        einheit: { organisation: 1, einzelperson: true, einheitsTyp: { freitext: 'Fachberater/in' }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Lehrte' }] },
        staerkeManuell: undefined,
        personal: [{ staerkeRolle: 0, funktionen: [{ code: 3 }] }],
      })
    );
    expect(bogenName(b)).toBe('Fachberater/in OV Lehrte');
    expect(staerkeText(b.st)).toBe('0/0/1=1');
    expect(b.thwTyp).toBeNull();
  });

  it('übernimmt den Einsatzbeginn als Eintreffzeit und rechnet den Stand alter Bögen um', () => {
    // 3532741 Minuten nach dem 01.01.2020 = 19.09.2026, 07:01 Ortszeit
    const b = bogenLesen(thw({ einsatz: { einsatzbeginn: 3532741 } }));
    const d = new Date(b.eintreffen);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 9, 19, 7, 1]);
    const alt = bogenLesen(thw({ schemaVersion: 5, stand: 2453 }));
    expect(new Date(alt.stand).getHours()).toBe(0);
    expect(bogenLesen(thw()).eintreffen).toBe('');
  });
});
