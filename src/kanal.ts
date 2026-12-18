// Verbindung zwischen geöffneten Einsatztagebuch-Tabs und der Brücke (bruecke.html) – Issue #11.
// BroadcastChannel erreicht alle Seiten derselben Adresse (Origin) im selben Browser.

export const KANAL = 'tz-etb-meldung';

/** App, aus der übergeben wird */
/** „erfassungsbogen“: nur Einlesen der PDF von erfassungsbogen.app (Issue #17), keine direkte Übergabe */
export type Quelle = 'meldung' | 'atemschutz' | 'einsatzauftrag' | 'abstuetzung' | 'lagekarte' | 'gefaehrdung' | 'erfassungsbogen' | 'meldekopf';

export interface TabInfo {
  tab: string;
  einsatz: string;
  /** Zeitpunkt (ms), zu dem der Tab zuletzt im Vordergrund war */
  aktiv: number;
  sichtbar: boolean;
}

export type KanalNachricht =
  | { art: 'frage' }
  | ({ art: 'da' } & TabInfo)
  | { art: 'weg'; tab: string }
  | { art: 'meldung'; an: string; id: string; pdf: Uint8Array; /** fehlt = App „Meldung“ */ quelle?: Quelle }
  | { art: 'ergebnis'; id: string; ok: boolean; text: string };

/** Den Tab wählen, der zuletzt im Vordergrund war (sichtbare zuerst). */
export function tabWaehlen(tabs: TabInfo[]): TabInfo | undefined {
  return [...tabs].sort((a, b) => Number(b.sichtbar) - Number(a.sichtbar) || b.aktiv - a.aktiv)[0];
}
