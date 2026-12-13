// Anlagen aufnehmen (Foto, Bild, PDF, sonstige Datei) und als ETB-Datei weitergeben.

import { DATEI_FORMAT, b64url, vonB64url, type Datei } from './codec';
import { sha256 } from './kette';
import { anlageHolen, anlageSpeichern } from './speicher';
import type { Anlage, Etb } from './typen';

const MAX_KANTE = 2000;
export const MAX_GROESSE = 25 * 1024 * 1024;

/** Große Fotos verkleinern (max. 2000 px Kante, JPEG) – spart Speicher und hält die PDF handlich. */
async function bildVerkleinern(datei: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(datei.type)) return datei;
  try {
    const bmp = await createImageBitmap(datei);
    const f = Math.min(1, MAX_KANTE / Math.max(bmp.width, bmp.height));
    if (f === 1 && datei.size < 1.5 * 1024 * 1024) {
      bmp.close();
      return datei;
    }
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f);
    c.height = Math.round(bmp.height * f);
    const ctx = c.getContext('2d');
    if (!ctx) return datei;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    return b && b.size < datei.size ? b : datei;
  } catch {
    return datei;
  }
}

/** Nimmt eine Datei als Anlage auf und legt den Inhalt lokal ab. */
export async function anlageAufnehmen(datei: File): Promise<Anlage> {
  if (datei.size > MAX_GROESSE) throw new Error(`„${datei.name}“ ist größer als 25 MB.`);
  const blob = await bildVerkleinern(datei);
  const typ = blob.type || datei.type || 'application/octet-stream';
  let name = datei.name || 'Anlage';
  if (blob !== datei && typ === 'image/jpeg') name = name.replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg';
  const h = await sha256(await blob.arrayBuffer());
  await anlageSpeichern(h, blob.type === typ ? blob : new Blob([blob], { type: typ }));
  return { name, typ, groesse: blob.size, h };
}

export function groesseText(byte: number): string {
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${Math.round(byte / 1024)} KB`;
  return `${(byte / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Vollständige ETB-Datei (JSON) mit allen Einträgen, Unterschriften und Anlagen. */
export async function dateiErzeugen(etbs: Etb[]): Promise<{ blob: Blob; fehlend: number }> {
  const anlagen: Datei['anlagen'] = {};
  let fehlend = 0;
  for (const a of etbs.flatMap((e) => e.eintraege.flatMap((x) => x.anlagen))) {
    if (anlagen[a.h]) continue;
    const b = await anlageHolen(a.h);
    if (!b) {
      fehlend++;
      continue;
    }
    anlagen[a.h] = { typ: b.type || a.typ, daten: b64url(new Uint8Array(await b.arrayBuffer())) };
  }
  const datei: Datei = { format: DATEI_FORMAT, version: 1, exportiert: new Date().toISOString(), etbs, anlagen };
  return { blob: new Blob([JSON.stringify(datei)], { type: 'application/json' }), fehlend };
}

/** Legt die Anlagen aus einer ETB-Datei lokal ab (nur, wenn die Prüfsumme stimmt). */
export async function dateiAnlagenUebernehmen(anlagen: Datei['anlagen']): Promise<number> {
  let n = 0;
  for (const [h, a] of Object.entries(anlagen)) {
    if (!a || typeof a.daten !== 'string') continue;
    const bytes = vonB64url(a.daten);
    if ((await sha256(bytes)) !== h) continue;
    await anlageSpeichern(h, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: a.typ || 'application/octet-stream' }));
    n++;
  }
  return n;
}
