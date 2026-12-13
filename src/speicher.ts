// Lokale Ablage im Browser. Nichts verlässt das Gerät.
//   Einsatztagebücher (Text) → localStorage
//   Anlagen (Dateien)        → IndexedDB, Schlüssel = SHA-256 des Inhalts

import { normalisieren, type Etb } from './typen';

const SCHLUESSEL = 'tz-einsatztagebuch-v1';

export function neueId(): string {
  return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 18);
}

export function alle(): Etb[] {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]');
    if (!Array.isArray(roh)) return [];
    return roh.map(normalisieren).filter((e): e is Etb => !!e);
  } catch {
    return [];
  }
}

function schreibe(liste: Etb[]): void {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
  } catch (e) {
    throw new Error('Speicher voll – bitte ältere Einsatztagebücher sichern und löschen. (' + String(e) + ')');
  }
}

export function hole(id: string): Etb | null {
  return alle().find((e) => e.id === id) ?? null;
}

export function speichere(etb: Etb): void {
  const liste = alle();
  etb.geaendert = new Date().toISOString();
  const i = liste.findIndex((e) => e.id === etb.id);
  if (i >= 0) liste[i] = etb;
  else liste.push(etb);
  schreibe(liste);
}

export function loesche(id: string): void {
  schreibe(alle().filter((e) => e.id !== id));
}

export function leer(): Etb {
  return { id: neueId(), einsatz: '', beginn: '', eintraege: [], erstellt: new Date().toISOString() };
}

// ---------- Anlagen (IndexedDB) ----------

const DB_NAME = 'tz-einsatztagebuch';
const STORE = 'anlagen';
let dbVersprechen: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbVersprechen ??= new Promise((ok, fehler) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
  return dbVersprechen;
}

function anfrage<T>(modus: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((ok, fehler) => {
        const t = d.transaction(STORE, modus);
        const r = f(t.objectStore(STORE));
        t.oncomplete = () => ok(r.result as T);
        t.onerror = () => fehler(t.error);
        t.onabort = () => fehler(t.error ?? new Error('Speichern abgebrochen (Speicher voll?)'));
      })
  );
}

export function anlageSpeichern(h: string, blob: Blob): Promise<void> {
  return anfrage<unknown>('readwrite', (s) => s.put(blob, h)).then(() => undefined);
}

export async function anlageHolen(h: string): Promise<Blob | null> {
  return (await anfrage<Blob | undefined>('readonly', (s) => s.get(h))) ?? null;
}

export async function anlageVorhanden(h: string): Promise<boolean> {
  return (await anfrage<number>('readonly', (s) => s.count(h))) > 0;
}

/** Entfernt Anlagen, auf die kein gespeichertes Einsatztagebuch mehr verweist. */
export async function anlagenAufraeumen(): Promise<void> {
  const benutzt = new Set(alle().flatMap((e) => e.eintraege.flatMap((x) => x.anlagen.map((a) => a.h))));
  const schluessel = await anfrage<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
  for (const k of schluessel) if (!benutzt.has(String(k))) await anfrage('readwrite', (s) => s.delete(k));
}
