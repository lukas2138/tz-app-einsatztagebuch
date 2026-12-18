// Sammel-PDF des Meldekopfs (meldekopf.erfassungsbogen.app) übernehmen – Issue #23.
// Die Bögen stammen aus dem Übungsbogen unter test/daten (erfundene Personen); die Sammlung ist im Format „eeb-einsatz“ nachgebaut.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { EEB_DATEI } from '../src/erfassungsbogen';
import { MK_BOEGEN_DATEI, MK_SAMMLUNG_DATEI, anlageName, eintragVorschlag, meldekopfAusPdf, sammlungLesen } from '../src/meldekopf';
import { datenAuslesen } from '../src/pdfdaten';

const fgrN = async (): Promise<Record<string, unknown>> => {
  const pdf = new Uint8Array(readFileSync(resolve(import.meta.dirname, 'daten/erfassungsbogen-uebung-fgr-n.pdf')));
  return JSON.parse((await datenAuslesen(pdf, EEB_DATEI))!) as Record<string, unknown>;
};

const bergung = (stand: number, mannschaft: number): Record<string, unknown> => ({
  schemaVersion: 13,
  stand,
  einheit: { organisation: 1, einheitsTyp: { code: 4 }, hierarchie: [{ bezeichnung: { code: 1 }, name: 'Lehrte', kurz: 'OLEH' }] },
  einsatz: { zeitraumVon: 2453, zeitraumBis: 2453, ortAuftrag: 'Hochwasser' },
  personalErfassung: 1,
  personal: [],
  staerkeManuell: { fuehrer: 0, unterfuehrer: 1, mannschaft, gesamt: 1 + mannschaft },
  fahrzeuge: [],
});

const eintrag = (id: string, schluessel: string, bogen: unknown, status = 0, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  einheitSchluessel: schluessel,
  empfangenAm: 1_766_000_000_000,
  quelle: 'scan',
  status,
  bogen,
  ...extra,
});

const sammlung = (eintraege: unknown[], art = 0): string =>
  JSON.stringify({ typ: 'eeb-einsatz', version: 1, einsatz: { id: 'x', name: 'Hochwasser Lehrte', art, angelegt: 0, geaendert: Date.UTC(2026, 11, 18, 9, 42), eintraege } });

async function pdfMit(dateien: Record<string, string>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  for (const [name, inhalt] of Object.entries(dateien)) await doc.attach(new TextEncoder().encode(inhalt), name, { mimeType: 'application/json' });
  return doc.save();
}

describe('Meldekopf', () => {
  it('liest die Sammel-PDF und bereitet den Eintrag mit anwesenden und abgerückten Einheiten vor', async () => {
    const n = await fgrN();
    const s = await meldekopfAusPdf(
      await pdfMit({
        [MK_SAMMLUNG_DATEI]: sammlung([
          // alte und neue Fassung der Bergungsgruppe: die neuere gilt
          eintrag('a1', 'B', bergung(3532700, 5)),
          eintrag('a2', 'B', bergung(3532741, 8)),
          eintrag('b1', 'N', n, 1),
          // in eine andere Einheit aufgegangen: nicht aufführen
          eintrag('c1', 'T', bergung(3532741, 3), 2),
        ]),
        [MK_BOEGEN_DATEI]: '[]',
      })
    );
    expect(s.einsatz).toBe('Hochwasser Lehrte');
    expect(s.einheiten).toHaveLength(2);
    expect(eintragVorschlag(s).text.split('\n')).toEqual([
      'Meldekopf „Hochwasser Lehrte“: 1 Einheit anwesend, Stärke 0/1/8=9',
      'Anwesend:',
      '– B OV Lehrte, Stärke 0/1/8=9',
      'Abgerückt:',
      '– FGr N OV Lehrte',
    ]);
    expect(anlageName(s)).toMatch(/^Meldekopf_Hochwasser-Lehrte_\d{6}DEZ26\.pdf$/);
  });

  it('zählt Übungsbögen in einem Einsatz nicht mit und beachtet verdrängte Fassungen', async () => {
    const n = await fgrN();
    const s = sammlungLesen(
      sammlung([
        eintrag('a1', 'B', bergung(3532700, 5)),
        // die neuere Fassung wurde von der Führungsstelle durch die ältere ersetzt
        eintrag('a2', 'B', bergung(3532741, 8), 0, { ersetztDurch: 'a1' }),
        eintrag('b1', 'N', n),
      ])
    );
    const zeilen = eintragVorschlag(s).text.split('\n');
    expect(zeilen[0]).toBe('Meldekopf „Hochwasser Lehrte“: 2 Einheiten anwesend, Stärke 0/1/5=6');
    expect(zeilen).toContain('– B OV Lehrte, Stärke 0/1/5=6');
    expect(zeilen).toContain('– FGr N OV Lehrte (ÜBUNG, zählt nicht), Stärke 0/2/7=9');
    expect(zeilen).toContain('   · MzGW, Heros Lehrte 24/55, THW-64404');
  });

  it('nimmt ohne Einsatz-Sammlung die Bögen aus einsatz.json, ohne Anwesenheit', async () => {
    const s = await meldekopfAusPdf(await pdfMit({ [MK_BOEGEN_DATEI]: JSON.stringify([bergung(3532741, 8), { kaputt: true }]) }));
    const v = eintragVorschlag(s);
    expect(v.text.split('\n')[0]).toBe('Meldekopf: 1 Einheit (Anwesenheit nicht angegeben)');
    expect(v.bem).toBe('1 Bogen nicht lesbar – siehe Anlage');
  });

  it('lehnt andere PDFs ab', async () => {
    await expect(meldekopfAusPdf(await pdfMit({}))).rejects.toThrow(/keine Sammel-PDF des Meldekopfs/);
    expect(() => sammlungLesen('{"typ":"anders"}')).toThrow(/beschädigt/);
  });
});
