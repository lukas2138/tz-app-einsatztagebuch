// Weitergabe eines Einsatztagebuchs über Link und QR-Code.
//   #e=…           komplettes ETB (Einträge, Unterschriften; Anlagen nur als Verweis)
//   #q=ID.i.n.…    Teil i von n – für QR-Codes, die ein ETB auf mehrere Codes verteilen
// Der Teil hinter „#“ wird vom Browser nicht an den Server geschickt – die Daten bleiben beim Nutzer.
// Anlagen (Fotos, PDFs) sind zu groß für Link und QR-Code; sie gehen nur mit der ETB-Datei mit.

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { normalisieren, type Etb } from './typen';

const VERSION = 1;

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function vonB64url(str: string): Uint8Array {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

/** Kurzform: Feldnamen gekürzt, leere Felder weggelassen. */
function kompakt(etb: Etb, mitBildern: boolean): unknown {
  return {
    v: VERSION,
    id: etb.id,
    ei: etb.einsatz,
    bg: etb.beginn,
    // Einsatzdaten-Entwurf (nur vor dem ersten Eintrag; danach stehen sie als Lfd. Nr. 1 in den Einträgen)
    ...(etb.einsatzdaten && !etb.eintraege.length ? { ed: etb.einsatzdaten } : {}),
    e: etb.eintraege.map((e) => {
      const o: Record<string, unknown> = { z: e.zeit, h: e.h };
      if (e.art !== 'eintrag') o.a = e.art;
      if (e.text) o.t = e.text;
      if (e.bem) o.b = e.bem;
      if (e.bezug !== undefined) o.r = e.bezug;
      if (e.anlagen.length) o.an = e.anlagen.map((a) => [a.name, a.typ, a.groesse, a.h]);
      if (e.sig.length) {
        o.s = e.sig.map((s) => {
          const x: unknown[] = [s.rolle, s.name, s.funktion, s.bildH ?? ''];
          if (mitBildern && s.bild) x.push(s.bild);
          return x;
        });
      }
      return o;
    }),
  };
}

function langform(o: unknown): Etb {
  if (!o || typeof o !== 'object' || (o as { v?: unknown }).v !== VERSION) throw new Error('Unbekanntes Datenformat');
  const r = o as Record<string, unknown>;
  const zeilen = Array.isArray(r.e) ? (r.e as Record<string, unknown>[]) : [];
  const etb = normalisieren({
    id: r.id,
    einsatz: r.ei,
    beginn: r.bg,
    einsatzdaten: r.ed,
    erstellt: new Date().toISOString(),
    eintraege: zeilen.map((e, i) => ({
      nr: i + 1,
      zeit: e.z,
      h: e.h,
      art: e.a ?? 'eintrag',
      text: e.t,
      bem: e.b,
      bezug: e.r,
      anlagen: (Array.isArray(e.an) ? (e.an as unknown[][]) : []).map((a) => ({ name: a[0], typ: a[1], groesse: a[2], h: a[3] })),
      sig: (Array.isArray(e.s) ? (e.s as unknown[][]) : []).map((s) => ({
        rolle: s[0],
        name: s[1],
        funktion: s[2],
        bildH: s[3] || undefined,
        bild: s[4],
      })),
    })),
  });
  if (!etb) throw new Error('Ungültige Daten');
  return etb;
}

function packen(o: unknown): string {
  return b64url(deflateSync(strToU8(JSON.stringify(o)), { level: 9 }));
}

function entpacken(str: string): unknown {
  return JSON.parse(strFromU8(inflateSync(vonB64url(str)))) as unknown;
}

/**
 * Feste Adresse der App in Link und QR-Code – unabhängig davon, unter welcher Adresse die App gerade läuft.
 * Eingelesen werden Codes mit jeder Adresse (auch ältere mit lukas2138.github.io), maßgeblich ist nur der Teil hinter „#“.
 */
export const APP_ADRESSE = 'https://einsatztagebuch.tz-lehrte.de/';
export const basis = (): string => APP_ADRESSE;

/** Link mit dem kompletten ETB inkl. Unterschriften (ohne Anlagen). */
export function linkFuer(etb: Etb): string {
  return basis() + '#e=' + packen(kompakt(etb, true));
}

/** Höchstlänge eines Links pro QR-Code – darüber wird der Code zu dicht, um ihn vom Bildschirm sicher zu lesen. */
export const QR_MAX_LAENGE = 1300;

/**
 * QR-Code-Inhalte für ein ETB (ohne Unterschriftsbilder und Anlagen).
 * Passt alles in einen Code, ist es ein normaler #e=-Link, sonst mehrere #q=-Teile.
 */
export function qrInhalte(etb: Etb): string[] {
  const daten = packen(kompakt(etb, false));
  const einzeln = basis() + '#e=' + daten;
  if (einzeln.length <= QR_MAX_LAENGE) return [einzeln];
  const kennung = Math.random().toString(36).slice(2, 8);
  const kopf = basis().length + 4 + kennung.length + 10;
  const stueck = Math.max(200, QR_MAX_LAENGE - kopf);
  const n = Math.ceil(daten.length / stueck);
  return Array.from({ length: n }, (_, i) => `${basis()}#q=${kennung}.${i + 1}.${n}.${daten.slice(i * stueck, (i + 1) * stueck)}`);
}

export interface Teil {
  kennung: string;
  i: number;
  n: number;
  daten: string;
}

export type Gelesen = { art: 'etb'; etb: Etb } | { art: 'teil'; teil: Teil };

/** Liest einen Link bzw. QR-Code-Inhalt. */
export function lesen(text: string): Gelesen {
  const t = text.trim();
  const e = t.match(/#e=([A-Za-z0-9_-]+)/);
  if (e?.[1]) return { art: 'etb', etb: langform(entpacken(e[1])) };
  const q = t.match(/#q=([a-z0-9]+)\.(\d+)\.(\d+)\.([A-Za-z0-9_-]+)/);
  if (q?.[1] && q[4]) return { art: 'teil', teil: { kennung: q[1], i: Number(q[2]), n: Number(q[3]), daten: q[4] } };
  throw new Error('Kein Einsatztagebuch-Code');
}

/** Sammelt die Teile mehrteiliger QR-Codes; liefert das ETB, sobald alle Teile da sind. */
export class TeileSammler {
  private readonly teile = new Map<string, Map<number, Teil>>();

  hinzu(t: Teil): { etb?: Etb; vorhanden: number; n: number } {
    const m = this.teile.get(t.kennung) ?? new Map<number, Teil>();
    this.teile.set(t.kennung, m);
    m.set(t.i, t);
    if (m.size < t.n) return { vorhanden: m.size, n: t.n };
    const daten = Array.from({ length: t.n }, (_, i) => m.get(i + 1)?.daten ?? '').join('');
    this.teile.delete(t.kennung);
    return { etb: langform(entpacken(daten)), vorhanden: t.n, n: t.n };
  }
}

// ---------- ETB-Datei (vollständig, mit Anlagen) ----------

export const DATEI_FORMAT = 'tz-einsatztagebuch';

export interface Datei {
  format: typeof DATEI_FORMAT;
  version: 1;
  exportiert: string;
  etbs: Etb[];
  /** Anlagen: SHA-256 → { typ, daten (base64) } */
  anlagen: Record<string, { typ: string; daten: string }>;
}

export function dateiLesen(text: string): { etbs: Etb[]; anlagen: Datei['anlagen'] } {
  const o: unknown = JSON.parse(text);
  if (!o || typeof o !== 'object' || (o as { format?: unknown }).format !== DATEI_FORMAT) {
    throw new Error('Keine Einsatztagebuch-Datei.');
  }
  const r = o as Partial<Datei>;
  const etbs = (Array.isArray(r.etbs) ? r.etbs : []).map(normalisieren).filter((e): e is Etb => !!e);
  if (!etbs.length) throw new Error('Die Datei enthält kein Einsatztagebuch.');
  return { etbs, anlagen: r.anlagen && typeof r.anlagen === 'object' ? r.anlagen : {} };
}
