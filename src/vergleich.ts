// Korrekturen hervorheben (Issue #22): Der Text eines Korrektureintrags wird wortweise mit dem Text des
// korrigierten Eintrags verglichen. Neue oder geänderte Wörter werden fett dargestellt (App und PDF).
// Die Hervorhebung wird beim Anzeigen berechnet – gespeicherte Einträge und Prüfkette bleiben unverändert.

export interface Stueck {
  text: string;
  /** neu bzw. geändert gegenüber dem korrigierten Eintrag → fett */
  neu: boolean;
}

/** Obergrenze für den Vergleich (Wörter × Wörter) – darüber wird nichts hervorgehoben */
const MAX_ZELLEN = 4_000_000;

const woerter = (t: string): string[] => t.split(/(\s+)/).filter((x) => x !== '');
const istLeer = (t: string): boolean => /^\s+$/.test(t);

/** Wörter von `neu`, die nicht in der längsten gemeinsamen Wortfolge mit `alt` liegen, gelten als geändert. */
export function aenderungenMarkieren(alt: string, neu: string): Stueck[] {
  const n = woerter(neu);
  const nw = n.filter((x) => !istLeer(x));
  const aw = woerter(alt).filter((x) => !istLeer(x));
  if (!nw.length) return neu ? [{ text: neu, neu: false }] : [];
  let gleich: boolean[];
  if (!aw.length) gleich = nw.map(() => false);
  else if (aw.length * nw.length > MAX_ZELLEN) gleich = nw.map(() => true);
  else {
    // Längste gemeinsame Teilfolge (LCS) über Wörter
    const breite = aw.length + 1;
    const l = new Uint16Array((nw.length + 1) * breite);
    for (let i = nw.length - 1; i >= 0; i--) {
      for (let j = aw.length - 1; j >= 0; j--) {
        l[i * breite + j] =
          nw[i] === aw[j] ? (l[(i + 1) * breite + j + 1] ?? 0) + 1 : Math.max(l[(i + 1) * breite + j] ?? 0, l[i * breite + j + 1] ?? 0);
      }
    }
    gleich = nw.map(() => false);
    let i = 0;
    let j = 0;
    while (i < nw.length && j < aw.length) {
      if (nw[i] === aw[j]) {
        gleich[i] = true;
        i++;
        j++;
      } else if ((l[(i + 1) * breite + j] ?? 0) >= (l[i * breite + j + 1] ?? 0)) i++;
      else j++;
    }
  }
  // Stücke bilden; Leerraum zwischen zwei geänderten Wörtern gehört mit zur Hervorhebung
  const aus: Stueck[] = [];
  let w = 0;
  n.forEach((t, k) => {
    let markiert: boolean;
    if (istLeer(t)) {
      const vor = gleich[w - 1] === false;
      const nach = gleich[w] === false && k < n.length - 1;
      markiert = vor && nach && !t.includes('\n');
    } else markiert = gleich[w++] === false;
    const letzte = aus.at(-1);
    if (letzte && letzte.neu === markiert) letzte.text += t;
    else aus.push({ text: t, neu: markiert });
  });
  return aus;
}
