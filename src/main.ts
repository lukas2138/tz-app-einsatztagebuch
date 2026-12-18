import './style.css';
import { anlageAufnehmen, dateiAnlagenUebernehmen, dateiErzeugen, groesseText } from './anlagen';
import { TeileSammler, dateiLesen, linkFuer, lesen, qrInhalte, type Teil } from './codec';
import { ROLLE, abgeschlossen, anlagenNr, einsatzSetzen, eintragen, fuehrendePerson, zusammenfuehren, type NeuerEintrag, naechsteNr } from './etb';
import { pruefen, sha256 } from './kette';
import { ALARMIERUNGSWEGE, FELDER, istLeer, istTaktischeZeit, leereEinsatzdaten, zeileTeilen, zeitGueltig, zeitVereinheitlichen, type Feld } from './einsatzdaten';
import { VERMERK, hinweise, seiteJeEintrag } from './layout';
import { aenderungenMarkieren } from './vergleich';
import { anlageName as lkAnlageName, eintragVorschlag as lkEintragVorschlag, lagekarteAusPdf, lagekarteHerkunftErlaubt } from './lagekarte';
import { anlageName as gbAnlageName, bezeichnung as gbBezeichnung, eintragVorschlag as gbEintragVorschlag, gefaehrdungAusPdf, gefaehrdungHerkunftErlaubt } from './gefaehrdung';
import { abstuetzungAusPdf, abstuetzungHerkunftErlaubt, anlageName as abAnlageName, eintragVorschlag as abEintragVorschlag } from './abstuetzung';
import { anlageName as asAnlageName, atemschutzAusPdf, atemschutzHerkunftErlaubt, eintragVorschlag as asEintragVorschlag } from './atemschutz';
import { KANAL, type KanalNachricht, type Quelle } from './kanal';
import { anlageName as ebAnlageName, eintragVorschlag as ebEintragVorschlag, erfassungsbogenAusPdf } from './erfassungsbogen-etb';
import { bogenLesen, bogenName } from './erfassungsbogen';
import { ErfassungsbogenSammler, istErfassungsbogenCode } from './erfassungsbogen-qr';
import { anlageName as mkAnlageName, bezeichnung as mkBezeichnung, eintragVorschlag as mkEintragVorschlag, meldekopfAusPdf } from './meldekopf';
import {
  anlageName as eaAnlageName,
  bezeichnung as eaBezeichnung,
  einsatzauftragAusPdf,
  einsatzauftragHerkunftErlaubt,
  eintragVorschlag as eaEintragVorschlag,
  vergleichen as eaVergleichen,
  type Einsatzauftrag,
} from './einsatzauftrag';
import { anlageName, eintragVorschlag, meldungAusPdf, meldungHerkunftErlaubt } from './meldung';
import { dateiName, pdfErzeugen, seitenBerechnen } from './pdf';
import { geraeteVerbinden } from './empfang';
import * as posteingang from './posteingang';
import type { Dokument, Geraet } from './kopplung';
import { herunterladen, qrPdf, qrPngSpeichern, qrSvg } from './qr';
import { KameraLeser, codeAusDatei, kameraVerfuegbar } from './qrleser';
import * as speicher from './speicher';
import type { Anlage, Eintrag, Etb, Unterschrift } from './typen';
import './thema';
import { empfangen, scannerAdresse, scannerKennungAusAdresse, verbinden, type Empfaenger, type Sender } from './fernscanner';
import { Unterschriftenfeld } from './unterschrift';
import { datumTaktisch, klartext, taktisch } from './zeit';

// ---------- Hilfen ----------

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt`);
  return el as T;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z] ?? z);

let meldungZeit = 0;
function melden(text: string, dauer = 3500): void {
  const m = $('meldung');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(meldungZeit);
  meldungZeit = window.setTimeout(() => m.classList.remove('sichtbar'), dauer);
}

function fehler(e: unknown): void {
  melden(e instanceof Error ? e.message : String(e), 6000);
}

/** Führt eine Aktion aus, sperrt dabei den Knopf und meldet Fehler. */
async function mitKnopf(knopf: HTMLButtonElement, f: () => Promise<void>): Promise<void> {
  if (knopf.disabled) return;
  knopf.disabled = true;
  try {
    await f();
  } catch (e) {
    fehler(e);
  } finally {
    knopf.disabled = false;
  }
}

const AKTIV_SCHLUESSEL = 'tz-einsatztagebuch-aktiv';
const ENTWURF = (id: string): string => `tz-einsatztagebuch-entwurf-${id}`;
const LETZTE_PERSON = 'tz-einsatztagebuch-person';

// ---------- Zustand ----------

type Modus = { art: 'eintrag' } | { art: 'korrektur' | 'anlage'; bezug: number };

let aktiv: Etb;
let gewaehlt: number | null = null;
let modus: Modus = { art: 'eintrag' };
let neueAnlagen: Anlage[] = [];
let renderLauf = 0;
let postStand = '';

// ---------- Liste ----------

function listeRendern(): void {
  const ul = $('etbs');
  const etbs = speicher.alle().sort((a, b) => (b.geaendert ?? b.erstellt).localeCompare(a.geaendert ?? a.erstellt));
  ul.innerHTML = '';
  if (!etbs.length) ul.innerHTML = '<li class="leer">Noch keine Einsatztagebücher.</li>';
  for (const e of etbs) {
    const li = document.createElement('li');
    const zu = abgeschlossen(e);
    li.innerHTML = `<button class="eintrag-liste${e.id === aktiv.id ? ' aktiv' : ''}">
        <span class="liste-symbol${zu ? ' zu' : ''}">ETB</span>
        <span class="liste-text"><strong>${esc(e.einsatz || '(ohne Bezeichnung)')}</strong>
        <small>${e.beginn ? datumTaktisch(e.beginn) + ' · ' : ''}${e.eintraege.length} Eintr.${zu ? ' · abgeschlossen' : ''}</small></span>
      </button>`;
    li.querySelector('button')?.addEventListener('click', () => {
      laden(e.id);
      document.body.classList.remove('liste-offen');
    });
    ul.appendChild(li);
  }
}

// ---------- Laden / Anzeigen ----------

function laden(id: string): void {
  const etb = speicher.hole(id);
  if (!etb) return;
  aktiv = etb;
  localStorage.setItem(AKTIV_SCHLUESSEL, id);
  gewaehlt = null;
  modus = { art: 'eintrag' };
  neueAnlagen = [];
  const entwurf = (() => {
    try {
      return JSON.parse(localStorage.getItem(ENTWURF(id)) ?? 'null') as { text?: string; bem?: string; bezug?: number } | null;
    } catch {
      return null;
    }
  })();
  $<HTMLTextAreaElement>('f-text').value = entwurf?.text ?? '';
  $<HTMLInputElement>('f-bem').value = entwurf?.bem ?? '';
  const bezug = entwurf?.bezug;
  if (bezug !== undefined && etb.eintraege.some((e) => e.nr === bezug)) modus = { art: 'korrektur', bezug };
  render();
}

function entwurfSichern(): void {
  const text = $<HTMLTextAreaElement>('f-text').value;
  const bem = $<HTMLInputElement>('f-bem').value;
  if (text || bem) localStorage.setItem(ENTWURF(aktiv.id), JSON.stringify({ text, bem, ...(modus.art === 'korrektur' ? { bezug: modus.bezug } : {}) }));
  else localStorage.removeItem(ENTWURF(aktiv.id));
}

function render(): void {
  const etb = aktiv;
  const zu = abgeschlossen(etb);
  const einsatz = $<HTMLInputElement>('f-einsatz');
  if (document.activeElement !== einsatz) einsatz.value = etb.einsatz;
  einsatz.readOnly = etb.eintraege.length > 0;
  $('einsatz-hinweis').hidden = !etb.eintraege.length;
  $('f-datum').textContent = etb.beginn ? datumTaktisch(etb.beginn) : '–';
  $('f-datum').title = etb.beginn ? `gesetzt am ${klartext(etb.beginn)}` : 'wird beim Ausfüllen von „Einsatz“ gesetzt';

  const person = fuehrendePerson(etb);
  $('fuehrung').hidden = !person;
  $('fuehrung').textContent = person ? `Geführt von: ${person.name}${person.funktion ? ` (${person.funktion})` : ''}` : '';
  $('abgeschlossen').hidden = !zu;

  $('neu').hidden = zu;
  $('neu-ende').hidden = !zu;
  $('btn-uebergabe').toggleAttribute('disabled', zu || !etb.einsatz.trim());
  $('btn-abschluss').toggleAttribute('disabled', zu || !etb.einsatz.trim());
  einsatzdatenRendern();
  formularRendern();
  void tabelleRendern();
  listeRendern();
}

// ---------- Einsatzdaten (Issue #21) ----------

const ED_FELD = (feld: Feld): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => $(`ed-${feld}`);
const wegeListe = ALARMIERUNGSWEGE as readonly string[];

/** Karte „Einsatzdaten“ nur bis zum ersten Eintrag – danach stehen sie als Lfd. Nr. 1 im ETB. */
function einsatzdatenRendern(): void {
  const etb = aktiv;
  const sichtbar = !etb.eintraege.length && !abgeschlossen(etb);
  $('einsatzdaten').hidden = !sichtbar;
  if (!sichtbar) return;
  const d = etb.einsatzdaten ?? leereEinsatzdaten();
  for (const { feld } of FELDER) {
    const el = ED_FELD(feld);
    if (document.activeElement === el) continue;
    if (feld === 'alarmierungsweg') {
      const frei = $<HTMLInputElement>('ed-alarmierungsweg-frei');
      const bekannt = !d.alarmierungsweg || (wegeListe.includes(d.alarmierungsweg) && d.alarmierungsweg !== 'Sonstiges');
      el.value = bekannt ? d.alarmierungsweg : 'Sonstiges';
      frei.hidden = bekannt;
      if (document.activeElement !== frei) frei.value = bekannt || d.alarmierungsweg === 'Sonstiges' ? '' : d.alarmierungsweg;
    } else el.value = d[feld];
  }
  zeitPruefen();
}

function zeitPruefen(): void {
  const el = $<HTMLInputElement>('ed-alarmierungszeitpunkt');
  const ok = zeitGueltig(el.value);
  el.classList.toggle('fehler', !ok);
  const h = $('ed-zeit-hinweis');
  h.classList.toggle('fehler', !ok);
  h.textContent = ok ? 'Format TThhmmMMMJJ' : 'Bitte im Format TThhmmMMMJJ angeben, z. B. 180947DEZ26';
}

function einsatzdatenSichern(): void {
  if (aktiv.eintraege.length) return;
  const d = leereEinsatzdaten();
  for (const { feld } of FELDER) d[feld] = ED_FELD(feld).value;
  const frei = $<HTMLInputElement>('ed-alarmierungsweg-frei');
  frei.hidden = d.alarmierungsweg !== 'Sonstiges';
  if (d.alarmierungsweg === 'Sonstiges' && frei.value.trim()) d.alarmierungsweg = frei.value.trim();
  if (istLeer(d)) delete aktiv.einsatzdaten;
  else aktiv.einsatzdaten = d;
  speicher.speichere(aktiv);
  zeitPruefen();
  formularRendern();
}

function formularRendern(): void {
  const etb = aktiv;
  $('neu-nr').textContent = String(naechsteNr(etb));
  const banner = $('neu-banner');
  banner.hidden = modus.art === 'eintrag';
  if (modus.art === 'korrektur') $('neu-banner-text').textContent = `Korrektur zu Lfd. Nr. ${modus.bezug} – der ursprüngliche Eintrag bleibt unverändert erhalten.`;
  if (modus.art === 'anlage') $('neu-banner-text').textContent = `Anlage nachreichen zu Lfd. Nr. ${modus.bezug}`;
  $('neu-titel').textContent = modus.art === 'korrektur' ? 'Korrektur' : modus.art === 'anlage' ? 'Anlage nachreichen' : 'Neuer Eintrag';
  const ohneEinsatz = !etb.einsatz.trim();
  $<HTMLButtonElement>('btn-eintragen').disabled = ohneEinsatz;
  $<HTMLButtonElement>('btn-eintragen').title = ohneEinsatz ? 'Bitte zuerst „Einsatz“ ausfüllen' : '';

  const ul = $('neu-anlagen');
  ul.innerHTML = '';
  neueAnlagen.forEach((a, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>📎 ${esc(a.name)} <small>(${groesseText(a.groesse)})</small></span><button class="knopf-flach" aria-label="Anlage entfernen">✕</button>`;
    li.querySelector('button')?.addEventListener('click', () => {
      neueAnlagen.splice(i, 1);
      formularRendern();
    });
    ul.appendChild(li);
  });

  // Posteingang zeigt, welche Übergabe gerade im Formular steht
  const stand = neueAnlagen.map((a) => a.h).join();
  if (stand !== postStand) {
    postStand = stand;
    void postRendern().catch(() => undefined);
  }

  const sel = gewaehlt !== null && !abgeschlossen(etb);
  $<HTMLButtonElement>('btn-aendern').disabled = !sel;
  $<HTMLButtonElement>('btn-nachreichen').disabled = !sel;
}

function anlageHtml(e: Eintrag, a: Anlage, i: number): string {
  return `<span class="anl"><a href="#" data-anlage="${esc(a.h)}" data-name="${esc(a.name)}">${esc(anlagenNr(e.nr, i))}: ${esc(a.name)}</a> <small>(${groesseText(a.groesse)})</small></span>`;
}

/** TThhmmMMMJJ mit fetter Uhrzeit */
function zeitHtml(iso: string): string {
  const t = taktisch(iso);
  return `${t.slice(0, 2)}<b>${t.slice(2, 6)}</b>${t.slice(6)}`;
}

/** Korrektureintrag: gegenüber dem korrigierten Eintrag neue oder geänderte Wörter fett (Issue #22) */
function korrekturHtml(etb: Etb, e: Eintrag): string {
  const alt = etb.eintraege.find((x) => x.nr === e.bezug)?.text;
  if (alt === undefined) return esc(e.text);
  return aenderungenMarkieren(alt, e.text)
    .map((st) => (st.neu ? `<b class="korr-neu">${esc(st.text)}</b>` : esc(st.text)))
    .join('');
}

/** Lfd. Nr. 1 „EINSATZDATEN“: Beschriftung fett, taktische Zeit mit fetter Uhrzeit */
function einsatzdatenHtml(text: string): string {
  return text
    .split('\n')
    .map((z) => {
      const t = zeileTeilen(z);
      if (!t) return esc(z);
      const w = t.wert.trim();
      const wert = istTaktischeZeit(w) ? `${esc(w.slice(0, 2))}<b>${esc(w.slice(2, 6))}</b>${esc(w.slice(6))}` : esc(w);
      return `<span class="ed-label">${esc(t.label)}</span> ${wert}`;
    })
    .join('\n');
}

function sigHtml(s: Unterschrift): string {
  const bild = s.bild ? `<img src="${esc(s.bild)}" alt="Unterschrift ${esc(s.name)}">` : '<span class="sig-frei" title="Unterschrift auf dem Ausdruck"></span>';
  return `<span class="sig"><small>${esc(s.rolle)}:</small>${bild}<span>${esc(s.name)}${s.funktion ? ` (${esc(s.funktion)})` : ''}</span></span>`;
}

async function tabelleRendern(): Promise<void> {
  const lauf = ++renderLauf;
  const etb = aktiv;
  const seiten = await seitenBerechnen(etb);
  if (lauf !== renderLauf) return;
  $('f-seiten').textContent = `${seiten.length} von ${seiten.length}`;
  const seiteVon = seiteJeEintrag(seiten);
  const hw = hinweise(etb);
  const tbody = $('eintraege');
  let html = '';
  let letzteSeite = 1;
  for (const e of etb.eintraege) {
    const s = seiteVon.get(e.nr) ?? letzteSeite;
    while (s > letzteSeite) {
      letzteSeite++;
      const erste = seiten[letzteSeite - 1]?.zeilen[0];
      const forts = erste?.fortsetzung ? ` · beginnt mit Fortsetzung von Lfd. Nr. ${erste.eintrag.nr}` : '';
      html += `<tr class="seitenwechsel"><td colspan="4">– Seite ${letzteSeite}${forts} –</td></tr>`;
    }
    const vermerk = VERMERK[e.art](e);
    const korrigiert = (hw.get(e.nr) ?? []).some((t) => t.startsWith('korrigiert'));
    html += `<tr class="zeile${gewaehlt === e.nr ? ' gewaehlt' : ''}${korrigiert ? ' korrigiert' : ''}" data-nr="${e.nr}">
      <td class="nr">${e.nr}</td>
      <td class="zeit" title="${esc(klartext(e.zeit))}">${zeitHtml(e.zeit)}</td>
      <td class="text">${vermerk ? `<span class="vermerk">${esc(vermerk)}</span>` : ''}${e.art === 'einsatzdaten' ? einsatzdatenHtml(e.text) : e.art === 'korrektur' ? korrekturHtml(etb, e) : esc(e.text)}${e.sig.map(sigHtml).join('')}</td>
      <td class="bem">${esc(e.bem)}${e.anlagen.map((a, i) => anlageHtml(e, a, i)).join('')}${(hw.get(e.nr) ?? [])
        .map((t) => `<span class="hinweis-zeile">${esc(t)}</span>`)
        .join('')}</td>
    </tr>`;
  }
  if (!etb.eintraege.length) {
    html = `<tr class="leer-zeile"><td colspan="4">${etb.einsatz.trim() ? 'Noch keine Einträge.' : 'Zuerst oben „Einsatz“ ausfüllen.'}</td></tr>`;
  }
  tbody.innerHTML = html;
  void pruefungAnzeigen(etb, lauf);
  void fehlendeAnlagenMarkieren(lauf);
  void anlagenStatus(etb, lauf);
  teilenVorbereiten();
}

async function pruefungAnzeigen(etb: Etb, lauf: number): Promise<void> {
  const el = $('pruef');
  if (!etb.eintraege.length) {
    el.textContent = 'Noch keine Einträge';
    el.className = 'marke grau';
    return;
  }
  try {
    const r = await pruefen(etb);
    if (lauf !== renderLauf) return;
    el.textContent = r.ok ? `✓ Prüfkette in Ordnung (${etb.eintraege.length} Einträge)` : `⚠ Ab Lfd. Nr. ${r.fehlerAb} verändert: ${r.grund}`;
    el.className = r.ok ? 'marke' : 'marke warn';
  } catch (e) {
    el.textContent = '⚠ ' + (e instanceof Error ? e.message : String(e));
    el.className = 'marke warn';
  }
}

/** Anlagen des ETB, deren Datei auf diesem Gerät nicht vorliegt */
async function fehlendeAnlagen(etb: Etb): Promise<Anlage[]> {
  const fehlend: Anlage[] = [];
  const gesehen = new Set<string>();
  for (const a of etb.eintraege.flatMap((e) => e.anlagen)) {
    if (gesehen.has(a.h)) continue;
    gesehen.add(a.h);
    if (!(await speicher.anlageVorhanden(a.h).catch(() => false))) fehlend.push(a);
  }
  return fehlend;
}

async function anlagenStatus(etb: Etb, lauf: number): Promise<void> {
  const n = (await fehlendeAnlagen(etb)).length;
  if (lauf !== renderLauf) return;
  $('anl-fehlt').hidden = !n;
  $('anl-nachladen').hidden = !n;
  $('anl-fehlt').textContent = n === 1 ? '1 Anlage fehlt auf diesem Gerät' : `${n} Anlagen fehlen auf diesem Gerät`;
}

async function fehlendeAnlagenMarkieren(lauf: number): Promise<void> {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('#eintraege a[data-anlage]')) {
    const da = await speicher.anlageVorhanden(a.dataset.anlage ?? '').catch(() => false);
    if (lauf !== renderLauf) return;
    if (!da) {
      a.classList.add('fehlt');
      a.title = 'Diese Anlage liegt auf diesem Gerät nicht vor (z. B. per Link/QR-Code übernommen). Mit der ETB-Datei weitergeben.';
      a.insertAdjacentHTML('afterend', ' <span class="fehlt">– nicht auf diesem Gerät</span>');
    }
  }
}

// ---------- Eintragen ----------

function modusSetzen(m: Modus): void {
  modus = m;
  formularRendern();
  $('neu').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function formularLeeren(): void {
  $<HTMLTextAreaElement>('f-text').value = '';
  $<HTMLInputElement>('f-bem').value = '';
  neueAnlagen = [];
  modus = { art: 'eintrag' };
  localStorage.removeItem(ENTWURF(aktiv.id));
}

async function eintragenKlick(): Promise<void> {
  const text = $<HTMLTextAreaElement>('f-text').value;
  const bem = $<HTMLInputElement>('f-bem').value;
  if (modus.art === 'anlage' && !neueAnlagen.length) throw new Error('Bitte mindestens eine Anlage hinzufügen.');
  const neu: NeuerEintrag = { art: modus.art, text, bem, anlagen: [...neueAnlagen] };
  if (modus.art !== 'eintrag') neu.bezug = modus.bezug;
  const e = await eintragen(aktiv, neu);
  speicher.speichere(aktiv);
  formularLeeren();
  gewaehlt = null;
  render();
  melden(`Lfd. Nr. ${e.nr} eingetragen (${taktisch(e.zeit)}).`);
  // Was eingetragen ist, gehört nicht mehr in den Posteingang
  if (e.anlagen.length) void postErledigt(e.anlagen.map((a) => a.h)).catch(fehler);
  $<HTMLTextAreaElement>('f-text').focus();
}

async function anlagenWaehlen(input: HTMLInputElement): Promise<void> {
  const dateien = [...(input.files ?? [])];
  input.value = '';
  for (const d of dateien) {
    try {
      neueAnlagen.push(await anlageAufnehmen(d));
      formularRendern();
    } catch (e) {
      fehler(e);
    }
  }
}

async function anlageOeffnen(h: string, name: string): Promise<void> {
  const blob = await speicher.anlageHolen(h);
  if (!blob) throw new Error('Diese Anlage liegt auf diesem Gerät nicht vor.');
  blobOeffnen(blob, name);
}

function blobOeffnen(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) herunterladen(blob, name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------- Übernehmen aus den Apps „Meldung“ (Issue #9), „Atemschutzüberwachung“ (Issue #10), „Einsatzauftrag“ (Issue #12) ----------

const QUELLE = {
  meldung: { app: 'Meldung', was: 'die Meldung', knopf: '✉ Meldung übernehmen', titel: '✉ Meldung', nachricht: 'tz-meldung', erlaubt: meldungHerkunftErlaubt },
  atemschutz: {
    app: 'Atemschutzüberwachung',
    was: 'die Atemschutzüberwachung',
    knopf: '⛑ Atemschutz übernehmen',
    titel: '⛑ Atemschutz',
    nachricht: 'tz-atemschutz',
    erlaubt: atemschutzHerkunftErlaubt,
  },
  einsatzauftrag: {
    app: 'Einsatzauftrag',
    was: 'der Einsatzauftrag',
    knopf: '➤ Einsatzauftrag übernehmen',
    titel: '➤ Einsatzauftrag',
    nachricht: 'tz-einsatzauftrag',
    erlaubt: einsatzauftragHerkunftErlaubt,
  },
  abstuetzung: {
    app: 'Abstützungen',
    was: 'der Montageplan',
    // für Montagepläne gibt es keinen eigenen Knopf zum Einlesen
    knopf: '',
    titel: '⌂ Abstützung',
    nachricht: 'tz-abstuetzung',
    erlaubt: abstuetzungHerkunftErlaubt,
  },
  lagekarte: {
    app: 'Lagekarte',
    was: 'die Lagekarte',
    // Zwischenstände kommen nur über die Übergabe; eine PDF lässt sich als Anlage anhängen
    knopf: '',
    titel: '⌖ Lagekarte',
    nachricht: 'tz-lagekarte',
    erlaubt: lagekarteHerkunftErlaubt,
  },
  gefaehrdung: {
    app: 'Gefährdungsbeurteilung',
    was: 'die Gefährdungsbeurteilung',
    knopf: '⚠ Gefährdung übernehmen',
    titel: '⚠ Gefährdung',
    nachricht: 'tz-gefaehrdung',
    erlaubt: gefaehrdungHerkunftErlaubt,
  },
  erfassungsbogen: {
    app: 'Erfassungsbogen',
    was: 'der Erfassungsbogen',
    knopf: '⤓ Erfassungsbogen übernehmen',
    titel: '⤓ Erfassungsbogen',
    // erfassungsbogen.app ist keine TZ-App: es gibt nur das Einlesen der PDF, keine direkte Übergabe (Issue #17)
    nachricht: '',
    erlaubt: (_herkunft: string) => false,
  },
  meldekopf: {
    app: 'Meldekopf',
    was: 'die Sammel-PDF des Meldekopfs',
    knopf: '⤓ Meldekopf übernehmen',
    titel: '⤓ Meldekopf',
    // meldekopf.erfassungsbogen.app ist keine TZ-App: nur Einlesen der Sammel-PDF, keine direkte Übergabe (Issue #23)
    nachricht: '',
    erlaubt: (_herkunft: string) => false,
  },
} as const satisfies Record<Quelle, unknown>;

interface Gelesen {
  /** Name der Anlage */
  name: string;
  v: { text: string; bem: string };
  bezeichnung: string;
  auftrag?: Einsatzauftrag;
}

/** Liest die Daten aus einer PDF der jeweiligen App; wirft, wenn es keine passende PDF ist. */
async function uebernahmeLesen(bytes: Uint8Array, quelle: Quelle): Promise<Gelesen> {
  if (quelle === 'meldung') {
    const m = await meldungAusPdf(bytes);
    return { name: anlageName(m), v: eintragVorschlag(m), bezeichnung: `Meldung${m.nr ? ` Nr. ${m.nr}` : ''}` };
  }
  if (quelle === 'einsatzauftrag') {
    const a = einsatzauftragAusPdf(bytes);
    return { name: eaAnlageName(a), v: eaEintragVorschlag(a), bezeichnung: eaBezeichnung(a), auftrag: a };
  }
  if (quelle === 'abstuetzung') {
    const a = await abstuetzungAusPdf(bytes);
    return { name: abAnlageName(a), v: abEintragVorschlag(a), bezeichnung: `Montageplan „${a.titel}“` };
  }
  if (quelle === 'erfassungsbogen') {
    const b = await erfassungsbogenAusPdf(bytes);
    return { name: ebAnlageName(b), v: ebEintragVorschlag(b), bezeichnung: `Erfassungsbogen ${bogenName(b)}` };
  }
  if (quelle === 'meldekopf') {
    const s = await meldekopfAusPdf(bytes);
    return { name: mkAnlageName(s), v: mkEintragVorschlag(s), bezeichnung: mkBezeichnung(s) };
  }
  if (quelle === 'gefaehrdung') {
    const g = await gefaehrdungAusPdf(bytes);
    return { name: gbAnlageName(g), v: gbEintragVorschlag(g), bezeichnung: gbBezeichnung(g) };
  }
  if (quelle === 'lagekarte') {
    const l = await lagekarteAusPdf(bytes);
    return { name: lkAnlageName(l), v: lkEintragVorschlag(l), bezeichnung: `Lagekarte Stand ${taktisch(l.stand)}` };
  }
  const a = await atemschutzAusPdf(bytes);
  return { name: asAnlageName(a), v: asEintragVorschlag(a), bezeichnung: 'Atemschutzüberwachung' };
}

/**
 * Bereitet aus einer PDF der App „Meldung“, „Atemschutzüberwachung“, „Einsatzauftrag“, „Abstützungen“, „Lagekarte“ bzw. „Gefährdungsbeurteilung“ einen neuen Eintrag vor:
 * Text in „Darstellung der Ereignisse“ (und „Bemerkungen“), die PDF als Anlage. Eingetragen wird erst mit „Eintragen“.
 * `einzeln`: nur in ein leeres Formular übernehmen (Posteingang), damit nicht zwei Übergaben in einem Eintrag landen.
 * `vorgelesen`: schon gelesene Daten mit eigener Anlage statt der PDF (QR-Code des Erfassungsbogens, Issue #19).
 */
async function uebernahmeVorbereiten(
  bytes: Uint8Array,
  quelle: Quelle,
  einzeln = false,
  vorgelesen?: { gelesen: Gelesen; datei: File }
): Promise<string> {
  const was = QUELLE[quelle].was;
  if (abgeschlossen(aktiv)) throw new Error(`Das Einsatztagebuch „${aktiv.einsatz}“ ist abgeschlossen – ${was} kann nicht übernommen werden.`);
  if (!aktiv.einsatz.trim()) throw new Error(`Bitte im Einsatztagebuch zuerst „Einsatz“ ausfüllen und ${was.replace(/^der /, 'den ')} dann erneut übernehmen.`);
  const { name, v, bezeichnung, auftrag } = vorgelesen?.gelesen ?? (await uebernahmeLesen(bytes, quelle));
  const textFeld = $<HTMLTextAreaElement>('f-text');
  const bemFeld = $<HTMLInputElement>('f-bem');
  if (einzeln) {
    // Nach dem Neuladen kann der Text derselben Übergabe noch als Entwurf dastehen – dann nur die Anlage ergänzen
    const derselbe = textFeld.value.trim() === v.text.trim() && bemFeld.value.trim() === v.bem.trim();
    if (neueAnlagen.length || ((textFeld.value.trim() || bemFeld.value.trim()) && !derselbe)) {
      throw new Error('Im Formular steht noch ein angefangener Eintrag. Bitte erst „Eintragen“ tippen oder das Formular leeren.');
    }
    textFeld.value = bemFeld.value = '';
  }
  if (auftrag) {
    const frueher = await frueherUebernommen(auftrag);
    if (frueher) return korrekturAnbieten(auftrag, bytes, frueher);
  }
  const anlage = await anlageAufnehmen(vorgelesen?.datei ?? new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' }));
  const frueher = quelle === 'einsatzauftrag' ? undefined : aktiv.eintraege.find((e) => e.anlagen.some((x) => x.name === anlage.name || x.h === anlage.h));
  if (modus.art !== 'eintrag') modus = { art: 'eintrag' };
  textFeld.value = textFeld.value.trim() ? `${textFeld.value.trimEnd()}\n\n${v.text}` : v.text;
  if (v.bem) bemFeld.value = bemFeld.value.trim() ? `${bemFeld.value.trim()}; ${v.bem}` : v.bem;
  if (!neueAnlagen.some((x) => x.h === anlage.h)) neueAnlagen.push(anlage);
  entwurfSichern();
  formularRendern();
  $('neu').scrollIntoView({ behavior: 'smooth', block: 'start' });
  textFeld.focus();
  const nr = (aktiv.eintraege.at(-1)?.nr ?? 0) + 1;
  const hinweis = frueher ? ` Achtung: ${bezeichnung} wurde bereits mit Lfd. Nr. ${frueher.nr} übernommen.` : '';
  return `${bezeichnung} in „${aktiv.einsatz}“ als Lfd. Nr. ${nr} vorbereitet – dort prüfen und „Eintragen“ tippen.${hinweis}`;
}

// ---------- Posteingang: Übergaben von verbundenen Geräten (Issue #14) ----------

/** Andere offene Tabs über Änderungen im Posteingang informieren */
const postKanal = 'BroadcastChannel' in window ? new BroadcastChannel('tz-etb-posteingang') : null;
let postVerwerfen: string | null = null;

/** Legt eine Übergabe ab. Erst danach bekommt das andere Gerät die Bestätigung. */
async function postAnnehmen(d: Dokument, g: Geraet): Promise<string> {
  const { bezeichnung } = await uebernahmeLesen(d.pdf, d.app);
  const h = await sha256(d.pdf);
  const schonDa = await posteingang.hole(h);
  if (!schonDa) {
    const pdf = new Blob([d.pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
    await posteingang.ablegen({ h, quelle: d.app, titel: bezeichnung, geraet: g.name, zeit: new Date().toISOString(), pdf });
    postKanal?.postMessage('neu');
    await postRendern();
    melden(`Posteingang: ${bezeichnung} von „${g.name}“`, 10000);
    if (document.visibilityState !== 'visible') document.title = `${QUELLE[d.app].titel} – ${TITEL}`;
  }
  return `${bezeichnung} liegt ${schonDa ? 'bereits ' : ''}im Posteingang des Einsatztagebuchs${aktiv.einsatz ? ` „${aktiv.einsatz}“` : ''}.`;
}

async function postRendern(): Promise<void> {
  const post = await posteingang.alle();
  $('post').hidden = !post.length;
  $('post-zahl').textContent = String(post.length);
  const ul = $('post-liste');
  ul.innerHTML = '';
  for (const p of post) {
    const imFormular = neueAnlagen.some((a) => a.h === p.h);
    const li = document.createElement('li');
    li.innerHTML = `<span class="post-text"><strong>${esc(QUELLE[p.quelle].titel.slice(0, 1))} ${esc(p.titel)}</strong>
        <small>${zeitHtml(p.zeit)} · von ${esc(p.geraet)}${imFormular ? ' · steht im Formular, noch nicht eingetragen' : ''}</small></span>
      <span class="aktionen">
        <button class="knopf primaer" data-post="uebernehmen"${imFormular ? ' disabled' : ''}>Übernehmen</button>
        <button class="knopf" data-post="ansehen">PDF ansehen</button>
        <button class="knopf gefahr" data-post="verwerfen">Verwerfen</button>
      </span>`;
    const knopf = (art: string, f: () => void | Promise<void>): void => {
      const b = li.querySelector<HTMLButtonElement>(`[data-post="${art}"]`);
      b?.addEventListener('click', () => void mitKnopf(b, async () => f()));
    };
    knopf('uebernehmen', async () => {
      const text = await uebernahmeVorbereiten(new Uint8Array(await p.pdf.arrayBuffer()), p.quelle, true);
      melden(text, 8000);
    });
    knopf('ansehen', () => blobOeffnen(p.pdf, `${p.titel}.pdf`));
    knopf('verwerfen', () => {
      postVerwerfen = p.h;
      $('vw-name').textContent = p.titel;
      $<HTMLDialogElement>('dlg-verwerfen').showModal();
    });
    ul.appendChild(li);
  }
}

/** Eingetragene Übergaben aus dem Posteingang nehmen */
async function postErledigt(hashes: string[]): Promise<void> {
  for (const h of hashes) await posteingang.entfernen(h);
  postKanal?.postMessage('neu');
  await postRendern();
}

$('vw-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-verwerfen').close());
$('vw-ok').addEventListener('click', () => {
  $<HTMLDialogElement>('dlg-verwerfen').close();
  if (postVerwerfen) void postErledigt([postVerwerfen]).catch(fehler);
  postVerwerfen = null;
});
if (postKanal) postKanal.onmessage = () => void postRendern().catch(() => undefined);

// ---------- Einsatzauftrag noch einmal übernehmen: Hinweis und KORREKTUR (Issue #13) ----------

interface Frueher {
  nr: number;
  /** unbekannt: Die frühere PDF liegt auf diesem Gerät nicht vor, verglichen wurde nur der Anlagenname. */
  inhalt: 'gleich' | 'geaendert' | 'unbekannt';
}

/** Sucht den jüngsten Eintrag, mit dem dieser Einsatzauftrag (gleiche Nr., Empfänger, Absendung) schon übernommen wurde. */
async function frueherUebernommen(a: Einsatzauftrag): Promise<Frueher | null> {
  const name = eaAnlageName(a);
  for (const e of [...aktiv.eintraege].reverse()) {
    for (const x of e.anlagen) {
      if (x.name !== name) continue;
      const blob = await speicher.anlageHolen(x.h).catch(() => null);
      if (!blob) {
        // ohne Nr., Empfänger und Absendung sagt der Name nichts aus
        if (a.laufendeNummer || a.empfaenger || a.abgesandtAm || a.abgesandtUm) return { nr: e.nr, inhalt: 'unbekannt' };
        continue;
      }
      try {
        const v = eaVergleichen(a, einsatzauftragAusPdf(new Uint8Array(await blob.arrayBuffer())));
        if (v !== 'verschieden') return { nr: e.nr, inhalt: v };
      } catch {
        // Anlage gleichen Namens ohne Einsatzauftrag-Daten
      }
    }
  }
  return null;
}

let offeneKorrektur: { etb: string; a: Einsatzauftrag; bytes: Uint8Array; bezug: number } | null = null;

/** Zeigt den Hinweis. Übernommen wird erst, wenn der Nutzer „Als KORREKTUR übernehmen“ tippt. */
function korrekturAnbieten(a: Einsatzauftrag, bytes: Uint8Array, frueher: Frueher): string {
  offeneKorrektur = { etb: aktiv.id, a, bytes, bezug: frueher.nr };
  $('ko-name').textContent = eaBezeichnung(a);
  $('ko-nr').textContent = String(frueher.nr);
  $('ko-inhalt').textContent = {
    gleich: 'Der Inhalt ist unverändert.',
    geaendert: 'Der Inhalt wurde seitdem geändert.',
    unbekannt: 'Ob sich der Inhalt geändert hat, lässt sich nicht feststellen, weil die frühere PDF auf diesem Gerät fehlt.',
  }[frueher.inhalt];
  $('ko-ersetzt').hidden = !($<HTMLTextAreaElement>('f-text').value.trim() || $<HTMLInputElement>('f-bem').value.trim() || neueAnlagen.length);
  const dlg = $<HTMLDialogElement>('dlg-korrektur');
  if (!dlg.open) dlg.showModal();
  return `${eaBezeichnung(a)} wurde in „${aktiv.einsatz}“ bereits mit Lfd. Nr. ${frueher.nr} übernommen. Bitte im Einsatztagebuch entscheiden, ob er als KORREKTUR noch einmal übernommen wird.`;
}

async function korrekturUebernehmen(): Promise<void> {
  const k = offeneKorrektur;
  $<HTMLDialogElement>('dlg-korrektur').close();
  if (!k || k.etb !== aktiv.id) return;
  const anlage = await anlageAufnehmen(new File([k.bytes as Uint8Array<ArrayBuffer>], eaAnlageName(k.a), { type: 'application/pdf' }));
  const v = eaEintragVorschlag(k.a);
  formularLeeren();
  $<HTMLTextAreaElement>('f-text').value = v.text;
  $<HTMLInputElement>('f-bem').value = v.bem;
  neueAnlagen = [anlage];
  modusSetzen({ art: 'korrektur', bezug: k.bezug });
  entwurfSichern();
  $<HTMLTextAreaElement>('f-text').focus();
  melden(`${eaBezeichnung(k.a)} als KORREKTUR zu Lfd. Nr. ${k.bezug} vorbereitet – prüfen und „Eintragen“ tippen.`, 8000);
}

async function uebernahmeDatei(input: HTMLInputElement, quelle: Quelle): Promise<void> {
  const datei = input.files?.[0];
  input.value = '';
  if (!datei) return;
  melden(await uebernahmeVorbereiten(new Uint8Array(await datei.arrayBuffer()), quelle), 8000);
}

/** Direkte Übergabe aus einer dieser Apps auf demselben Gerät (#meldung-empfang, #atemschutz-empfang, #einsatzauftrag-empfang, #abstuetzung-empfang, #lagekarte-empfang, #gefaehrdung-empfang). */
function uebernahmeEmpfangen(quelle: Quelle): void {
  const q = QUELLE[quelle];
  const absender = window.opener as Window | null;
  if (!absender) {
    melden(`Die App „${q.app}“ ist nicht mehr erreichbar – bitte ${q.knopf ? `die PDF über „${q.knopf}“ einlesen` : 'dort noch einmal übergeben'}.`, 8000);
    return;
  }
  let erledigt = false;
  window.addEventListener('message', (ev: MessageEvent) => {
    if (erledigt || ev.source !== absender || !q.erlaubt(ev.origin)) return;
    const d = ev.data as { art?: string; pdf?: unknown } | null;
    if (d?.art !== q.nachricht || !(d.pdf instanceof Uint8Array || d.pdf instanceof ArrayBuffer)) return;
    erledigt = true;
    const bytes = d.pdf instanceof Uint8Array ? d.pdf : new Uint8Array(d.pdf);
    const antwort = (ok: boolean, text: string): void => absender.postMessage({ art: 'tz-etb-ergebnis', ok, text }, ev.origin);
    uebernahmeVorbereiten(bytes, quelle).then(
      (text) => {
        melden(text, 10000);
        antwort(true, text);
      },
      (e: unknown) => {
        const text = e instanceof Error ? e.message : String(e);
        melden(text, 10000);
        antwort(false, text);
      }
    );
  });
  // Bereitschaft melden; die Daten kommen nur von der jeweiligen App (Prüfung oben)
  absender.postMessage({ art: 'tz-etb-bereit' }, '*');
}

// ---------- Übergabe in einem bereits geöffneten Tab empfangen (Issue #11) ----------
// Die Apps „Meldung“, „Atemschutzüberwachung“ und „Einsatzauftrag“ erreichen offene ETB-Tabs über die Brücke (bruecke.html) und BroadcastChannel.

const TAB_ID = Math.random().toString(36).slice(2, 10);
let zuletztAktiv = document.hasFocus() ? Date.now() : 0;
const TITEL = document.title;

function tabBereit(): void {
  if (!('BroadcastChannel' in window)) return;
  const kanal = new BroadcastChannel(KANAL);
  const da = (): void =>
    kanal.postMessage({
      art: 'da',
      tab: TAB_ID,
      einsatz: aktiv.einsatz,
      aktiv: zuletztAktiv,
      sichtbar: document.visibilityState === 'visible',
    } satisfies KanalNachricht);
  kanal.onmessage = (ev: MessageEvent<KanalNachricht>) => {
    const n = ev.data;
    if (n?.art === 'frage') da();
    if (n?.art === 'meldung' && n.an === TAB_ID && n.pdf instanceof Uint8Array) {
      const quelle: Quelle = n.quelle ?? 'meldung';
      uebernahmeVorbereiten(n.pdf, quelle).then(
        (text) => {
          melden(text, 10000);
          if (document.visibilityState !== 'visible') document.title = `${QUELLE[quelle].titel} – ${TITEL}`;
          kanal.postMessage({ art: 'ergebnis', id: n.id, ok: true, text } satisfies KanalNachricht);
        },
        (e: unknown) => {
          const text = e instanceof Error ? e.message : String(e);
          melden(text, 10000);
          kanal.postMessage({ art: 'ergebnis', id: n.id, ok: false, text } satisfies KanalNachricht);
        }
      );
    }
  };
  const vorne = (): void => {
    zuletztAktiv = Date.now();
    document.title = TITEL;
    da();
  };
  window.addEventListener('focus', vorne);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? vorne() : da()));
  window.addEventListener('pagehide', () => kanal.postMessage({ art: 'weg', tab: TAB_ID } satisfies KanalNachricht));
  da();
}

// ---------- Übergabe / Abschluss ----------

const pad1 = new Unterschriftenfeld($<HTMLCanvasElement>('ue-sig-1'));
const pad2 = new Unterschriftenfeld($<HTMLCanvasElement>('ue-sig-2'));
let ueArt: 'uebergabe' | 'abschluss' = 'uebergabe';

function uebergabeOeffnen(art: 'uebergabe' | 'abschluss'): void {
  ueArt = art;
  const person = fuehrendePerson(aktiv) ?? (JSON.parse(localStorage.getItem(LETZTE_PERSON) ?? 'null') as { name: string; funktion: string } | null);
  $('ue-titel').textContent = art === 'uebergabe' ? 'Übergabe des Einsatztagebuchs' : 'Abschluss des Einsatztagebuchs';
  $('ue-hinweis').textContent =
    art === 'uebergabe'
      ? 'Die Übergabe wird als eigener Eintrag mit Namen und Unterschrift eingetragen. Danach wird das ETB weitergeführt.'
      : 'Der Abschluss wird als letzter Eintrag mit Namen und Unterschrift eingetragen. Danach sind keine weiteren Einträge möglich.';
  $('ue-rolle-1').textContent = art === 'uebergabe' ? ROLLE.uebergeben : ROLLE.gefuehrt;
  $('ue-person-2').hidden = art !== 'uebergabe';
  $<HTMLInputElement>('ue-name-1').value = person?.name ?? '';
  $<HTMLInputElement>('ue-funktion-1').value = person?.funktion ?? '';
  $<HTMLInputElement>('ue-name-2').value = '';
  $<HTMLInputElement>('ue-funktion-2').value = '';
  $<HTMLTextAreaElement>('ue-text').value = '';
  $('ue-ok').textContent = art === 'uebergabe' ? 'Übergabe eintragen' : 'Abschließen';
  $<HTMLDialogElement>('dlg-uebergabe').showModal();
  requestAnimationFrame(() => {
    pad1.vorbereiten();
    pad2.vorbereiten();
  });
}

async function uebergabeEintragen(): Promise<void> {
  const name1 = $<HTMLInputElement>('ue-name-1').value.trim();
  const name2 = $<HTMLInputElement>('ue-name-2').value.trim();
  if (!name1) throw new Error('Bitte den Namen der Person angeben, die das ETB geführt hat.');
  if (ueArt === 'uebergabe' && !name2) throw new Error('Bitte den Namen der übernehmenden Person angeben.');
  const sig: Unterschrift[] = [];
  const s1: Unterschrift = { rolle: ueArt === 'uebergabe' ? ROLLE.uebergeben : ROLLE.gefuehrt, name: name1, funktion: $<HTMLInputElement>('ue-funktion-1').value.trim() };
  const b1 = pad1.alsPng();
  if (b1) s1.bild = b1;
  sig.push(s1);
  if (ueArt === 'uebergabe') {
    const s2: Unterschrift = { rolle: ROLLE.uebernommen, name: name2, funktion: $<HTMLInputElement>('ue-funktion-2').value.trim() };
    const b2 = pad2.alsPng();
    if (b2) s2.bild = b2;
    sig.push(s2);
  }
  const e = await eintragen(aktiv, { art: ueArt, text: $<HTMLTextAreaElement>('ue-text').value, sig });
  speicher.speichere(aktiv);
  const neuePerson = ueArt === 'uebergabe' ? sig[1] : sig[0];
  if (neuePerson) localStorage.setItem(LETZTE_PERSON, JSON.stringify({ name: neuePerson.name, funktion: neuePerson.funktion }));
  $<HTMLDialogElement>('dlg-uebergabe').close();
  gewaehlt = null;
  render();
  melden(ueArt === 'uebergabe' ? `Übergabe als Lfd. Nr. ${e.nr} eingetragen.` : `Einsatztagebuch mit Lfd. Nr. ${e.nr} abgeschlossen.`);
}

// ---------- PDF / Drucken / Datei ----------

async function pdfBlob(): Promise<Blob> {
  const r = await pdfErzeugen(aktiv, { mitAnlagen: $<HTMLInputElement>('opt-anlagen').checked });
  if (r.anlagen.fehlend.length) melden(`Nicht in der PDF: ${r.anlagen.fehlend.join('; ')}`, 8000);
  return new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

async function dateiBlob(): Promise<Blob> {
  const { blob, fehlend } = await dateiErzeugen([aktiv]);
  if (fehlend) melden(`${fehlend} Anlage(n) liegen auf diesem Gerät nicht vor und fehlen in der Datei.`, 6000);
  return blob;
}

// ---------- Teilen: Link & QR ----------

let qrCodes: string[] = [];
let qrIndex = 0;

function qrZeigen(): void {
  const code = qrCodes[qrIndex] ?? '';
  $('qr').innerHTML = qrSvg(code);
  $('qr-blaettern').hidden = qrCodes.length < 2;
  $('qr-stand').textContent = `Code ${qrIndex + 1} von ${qrCodes.length}`;
}

function teilenOeffnen(): void {
  if (!aktiv.einsatz.trim()) throw new Error('Bitte zuerst „Einsatz“ ausfüllen.');
  const link = linkFuer(aktiv);
  qrCodes = qrInhalte(aktiv);
  qrIndex = 0;
  $<HTMLTextAreaElement>('link').value = link;
  const anlagen = aktiv.eintraege.reduce((n, e) => n + e.anlagen.length, 0);
  const sigs = aktiv.eintraege.reduce((n, e) => n + e.sig.filter((s) => s.bild).length, 0);
  const teile = [`Link: alle ${aktiv.eintraege.length} Einträge${sigs ? ' mit Unterschriften' : ''}.`];
  teile.push(qrCodes.length > 1 ? `QR-Code: verteilt auf ${qrCodes.length} Codes – alle nacheinander einlesen.` : 'QR-Code: alle Einträge in einem Code.');
  if (sigs) teile.push('Unterschriftsbilder sind im QR-Code nicht enthalten.');
  const umfang = $('teilen-umfang');
  umfang.textContent = teile.join(' ');
  if (anlagen) umfang.insertAdjacentHTML('beforeend', ` <span class="teilen-warnung">Link und QR-Code enthalten keine Anlagen.</span>`);
  $('teilen-datei').hidden = !anlagen;
  $('teilen-anlagen').textContent = anlagen === 1 ? 'Dieses ETB hat 1 Anlage.' : `Dieses ETB hat ${anlagen} Anlagen.`;
  qrZeigen();
  $<HTMLDialogElement>('dlg-teilen').showModal();
}

// ---------- Übernehmen (Link, QR-Code, Datei) ----------

async function uebernehmen(ein: Etb): Promise<string> {
  const r = zusammenfuehren(speicher.hole(ein.id), ein, speicher.neueId);
  speicher.speichere(r.etb);
  laden(r.etb.id);
  const name = r.etb.einsatz || '(ohne Bezeichnung)';
  const pr = await pruefen(r.etb).catch(() => ({ ok: false }));
  const fehlend = (await fehlendeAnlagen(r.etb)).length;
  const warnung =
    (pr.ok ? '' : ' ⚠ Prüfkette stimmt nicht – Inhalt bitte prüfen.') +
    (fehlend ? ` ${fehlend} Anlage(n) fehlen – mit „Anlagen nachladen“ aus der ETB-Datei ergänzen.` : '');
  switch (r.art) {
    case 'neu':
      return `„${name}“ übernommen (${r.etb.eintraege.length} Einträge) – kann hier weitergeführt werden.${warnung}`;
    case 'ergaenzt':
      return `„${name}“: ${r.neueEintraege} neue Einträge ergänzt.${warnung}`;
    case 'gleich':
      return `„${name}“ ist auf diesem Gerät bereits aktuell.${fehlend ? ` ${fehlend} Anlage(n) fehlen weiterhin.` : ''}`;
    case 'abweichend':
      return `„${name}“ wurde auf beiden Geräten getrennt weitergeführt – als eigenes Einsatztagebuch abgelegt.${warnung}`;
  }
}

/** Fehlende Anlagen des aktiven ETB aus einer ETB-Datei ergänzen (neue Einträge in der Datei werden mit übernommen). */
async function anlagenNachladen(datei: File): Promise<void> {
  const vorher = (await fehlendeAnlagen(aktiv)).length;
  const { etbs, anlagen } = dateiLesen(await datei.text());
  await dateiAnlagenUebernehmen(anlagen);
  const meldungen: string[] = [];
  const passend = etbs.find((e) => e.id === aktiv.id);
  if (passend) {
    const t = await uebernehmen(passend);
    if (!t.includes('bereits aktuell')) meldungen.push(t);
  } else render();
  const nachher = (await fehlendeAnlagen(aktiv)).length;
  const ergaenzt = vorher - nachher;
  meldungen.unshift(
    ergaenzt > 0
      ? `${ergaenzt} Anlage(n) ergänzt.${nachher ? ` ${nachher} fehlen noch – sie sind auch in dieser Datei nicht enthalten.` : ''}`
      : 'Die Datei enthält keine der fehlenden Anlagen.'
  );
  melden(meldungen.join(' '), 7000);
}

async function dateiEinlesen(datei: File): Promise<void> {
  const { etbs, anlagen } = dateiLesen(await datei.text());
  await dateiAnlagenUebernehmen(anlagen);
  const meldungen: string[] = [];
  for (const e of etbs) meldungen.push(await uebernehmen(e));
  melden(meldungen.join(' '), 7000);
}

// ---------- QR-Code einlesen ----------

const sammler = new TeileSammler();
const gefunden = new Map<string, Etb>();
const teilStand = new Map<string, string>();
const leser = new KameraLeser($<HTMLVideoElement>('qrl-video'), (t) => codeVerarbeiten(t));
let letzterCode = '';

function qrlStatus(text: string, istFehler = false): void {
  const s = $('qrl-status');
  s.textContent = text;
  s.classList.toggle('fehler', istFehler);
}

function qrlListe(): void {
  const ul = $('qrl-liste');
  ul.innerHTML = '';
  for (const [, t] of teilStand) ul.insertAdjacentHTML('beforeend', `<li>▦ <span>${esc(t)}</span></li>`);
  for (const e of gefunden.values()) {
    ul.insertAdjacentHTML('beforeend', `<li>✓ <span>${esc(e.einsatz || '(ohne Bezeichnung)')} <small>${e.eintraege.length} Einträge</small></span></li>`);
  }
  $<HTMLButtonElement>('qrl-uebernehmen').disabled = !gefunden.size;
}

function teilAufnehmen(t: Teil): void {
  const r = sammler.hinzu(t);
  if (r.etb) {
    teilStand.delete(t.kennung);
    gefunden.set(r.etb.id, r.etb);
    qrlStatus(`Alle ${r.n} Codes gelesen: „${r.etb.einsatz}“.`);
    if (leser.aktiv) leserStoppen();
  } else {
    teilStand.set(t.kennung, `Mehrteiliger Code: ${r.vorhanden} von ${r.n} gelesen`);
    qrlStatus(`Code ${t.i} von ${t.n} gelesen – weiter mit dem nächsten.`);
  }
  qrlListe();
}

// ---------- QR-Code des Erfassungsbogens (erfassungsbogen.app, Issue #19) ----------

const eebSammler = new ErfassungsbogenSammler();

/** Eintrag aus einem per QR-Code gelesenen Erfassungsbogen vorbereiten; Anlage ist der Bogen als Datei (Format von erfassungsbogen.app). */
async function erfassungsbogenQrVorbereiten(json: string): Promise<string> {
  const b = bogenLesen(json);
  const name = ebAnlageName(b).replace(/\.pdf$/, '.json');
  const gelesen: Gelesen = { name, v: ebEintragVorschlag(b), bezeichnung: `Erfassungsbogen ${bogenName(b)}` };
  const bytes = new TextEncoder().encode(json);
  return uebernahmeVorbereiten(bytes, 'erfassungsbogen', false, { gelesen, datei: new File([bytes], name, { type: 'application/json' }) });
}

function erfassungsbogenCode(text: string): void {
  try {
    const r = eebSammler.aufnehmen(text);
    if (r.art === 'teil') {
      teilStand.set('erfassungsbogen', `Erfassungsbogen: ${r.haben} von ${r.anzahl} Codes gelesen`);
      qrlStatus(r.neu ? `Erfassungsbogen: ${r.haben} von ${r.anzahl} Codes gelesen – weiter mit dem nächsten.` : 'Diesen Teil gab es schon – weiter mit dem nächsten.');
      qrlListe();
      return;
    }
    teilStand.delete('erfassungsbogen');
    qrlListe();
    if (leser.aktiv) leserStoppen();
    qrlStatus('Erfassungsbogen gelesen – Eintrag wird vorbereitet …');
    erfassungsbogenQrVorbereiten(r.json)
      .then((t) => {
        // Gelesene Einsatztagebücher nicht verwerfen und ein verbundenes Handy nicht trennen: dann bleibt der Dialog offen
        if (!gefunden.size && !empfaenger) $<HTMLDialogElement>('dlg-qr-lesen').close();
        else qrlStatus(t);
        melden(t, 8000);
      })
      .catch((e: unknown) => qrlStatus(e instanceof Error ? e.message : String(e), true));
  } catch (e) {
    teilStand.delete('erfassungsbogen');
    qrlListe();
    qrlStatus(e instanceof Error ? e.message : String(e), true);
  }
}

function codeVerarbeiten(text: string): void {
  if (text === letzterCode) return;
  letzterCode = text;
  if (istErfassungsbogenCode(text)) {
    erfassungsbogenCode(text);
    return;
  }
  try {
    const g = lesen(text);
    if (g.art === 'etb') {
      gefunden.set(g.etb.id, g.etb);
      qrlStatus(`Gelesen: „${g.etb.einsatz}“.`);
      if (leser.aktiv) leserStoppen();
      qrlListe();
    } else teilAufnehmen(g.teil);
  } catch {
    qrlStatus('Kein Einsatztagebuch-Code und kein Erfassungsbogen.', true);
  }
}

function leserStoppen(): void {
  leser.stoppen();
  $('qrl-kamera').hidden = true;
  $('qrl-kamera-btn').textContent = '📷 Kamera starten';
}

function qrLesenOeffnen(): void {
  gefunden.clear();
  eebSammler.leeren();
  teilStand.clear();
  letzterCode = '';
  qrlStatus('');
  qrlListe();
  $('qrl-kamera-btn').hidden = !kameraVerfuegbar();
  $<HTMLDialogElement>('dlg-qr-lesen').showModal();
}

// ---------- Neues ETB ----------

function neuesEtb(): void {
  if (!aktiv.einsatz.trim() && !aktiv.eintraege.length) {
    $<HTMLInputElement>('f-einsatz').focus();
    return;
  }
  const etb = speicher.leer();
  speicher.speichere(etb);
  laden(etb.id);
  $<HTMLInputElement>('f-einsatz').focus();
}

// ---------- Ereignisse ----------

$('btn-liste').addEventListener('click', () => document.body.classList.toggle('liste-offen'));
$('btn-neu').addEventListener('click', neuesEtb);

$<HTMLInputElement>('f-einsatz').addEventListener('input', (ev) => {
  try {
    einsatzSetzen(aktiv, (ev.target as HTMLInputElement).value);
    speicher.speichere(aktiv);
    $('f-datum').textContent = aktiv.beginn ? datumTaktisch(aktiv.beginn) : '–';
    formularRendern();
    $('btn-uebergabe').toggleAttribute('disabled', !aktiv.einsatz.trim());
    $('btn-abschluss').toggleAttribute('disabled', !aktiv.einsatz.trim());
    listeRendern();
  } catch (e) {
    fehler(e);
  }
});
$('f-einsatz').addEventListener('change', () => render());

for (const { feld } of FELDER) ED_FELD(feld).addEventListener('input', einsatzdatenSichern);
$('ed-alarmierungsweg').addEventListener('change', () => {
  einsatzdatenSichern();
  if ($<HTMLSelectElement>('ed-alarmierungsweg').value === 'Sonstiges') $<HTMLInputElement>('ed-alarmierungsweg-frei').focus();
});
$('ed-alarmierungsweg-frei').addEventListener('input', einsatzdatenSichern);
$('ed-alarmierungszeitpunkt').addEventListener('change', () => {
  const el = $<HTMLInputElement>('ed-alarmierungszeitpunkt');
  el.value = zeitVereinheitlichen(el.value);
  einsatzdatenSichern();
});
$('ed-jetzt').addEventListener('click', () => {
  $<HTMLInputElement>('ed-alarmierungszeitpunkt').value = taktisch(new Date());
  einsatzdatenSichern();
});

$('f-text').addEventListener('input', entwurfSichern);
$('f-bem').addEventListener('input', entwurfSichern);
const tastatur = (ev: KeyboardEvent): void => {
  if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    $('btn-eintragen').click();
  }
};
$('f-text').addEventListener('keydown', tastatur);
$('f-bem').addEventListener('keydown', tastatur);

const btnEintragen = $<HTMLButtonElement>('btn-eintragen');
btnEintragen.addEventListener('click', () => void mitKnopf(btnEintragen, eintragenKlick).then(formularRendern));
$('f-anlage').addEventListener('change', (ev) => void anlagenWaehlen(ev.target as HTMLInputElement));
$('f-foto').addEventListener('change', (ev) => void anlagenWaehlen(ev.target as HTMLInputElement));
$('f-meldung').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'meldung').catch(fehler));
$('f-atemschutz').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'atemschutz').catch(fehler));
$('f-einsatzauftrag').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'einsatzauftrag').catch(fehler));
$('f-erfassungsbogen').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'erfassungsbogen').catch(fehler));
$('f-meldekopf').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'meldekopf').catch(fehler));
$('f-gefaehrdung').addEventListener('change', (ev) => uebernahmeDatei(ev.target as HTMLInputElement, 'gefaehrdung').catch(fehler));
const btnKorrektur = $<HTMLButtonElement>('ko-ok');
btnKorrektur.addEventListener('click', () => void mitKnopf(btnKorrektur, korrekturUebernehmen));
$('ko-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-korrektur').close());
$('dlg-korrektur').addEventListener('close', () => (offeneKorrektur = null));
$('neu-banner-abbruch').addEventListener('click', () => {
  if (modus.art === 'korrektur') formularLeeren();
  modus = { art: 'eintrag' };
  formularRendern();
});

$('eintraege').addEventListener('click', (ev) => {
  const ziel = ev.target as HTMLElement;
  const link = ziel.closest<HTMLAnchorElement>('a[data-anlage]');
  if (link) {
    ev.preventDefault();
    anlageOeffnen(link.dataset.anlage ?? '', link.dataset.name ?? 'Anlage').catch(fehler);
    return;
  }
  const tr = ziel.closest<HTMLTableRowElement>('tr.zeile');
  if (!tr) return;
  const nr = Number(tr.dataset.nr);
  gewaehlt = gewaehlt === nr ? null : nr;
  document.querySelectorAll('#eintraege tr.zeile').forEach((z) => z.classList.toggle('gewaehlt', Number((z as HTMLElement).dataset.nr) === gewaehlt));
  formularRendern();
});

$('btn-aendern').addEventListener('click', () => {
  const e = aktiv.eintraege.find((x) => x.nr === gewaehlt);
  if (!e) return;
  $<HTMLTextAreaElement>('f-text').value = e.text;
  $<HTMLInputElement>('f-bem').value = '';
  modusSetzen({ art: 'korrektur', bezug: e.nr });
  entwurfSichern();
  $<HTMLTextAreaElement>('f-text').focus();
});
$('btn-nachreichen').addEventListener('click', () => {
  if (gewaehlt === null) return;
  modusSetzen({ art: 'anlage', bezug: gewaehlt });
  $<HTMLInputElement>('f-anlage').click();
});

const btnPdf = $<HTMLButtonElement>('btn-pdf');
btnPdf.addEventListener('click', () =>
  void mitKnopf(btnPdf, async () => herunterladen(await pdfBlob(), dateiName(aktiv, '.pdf')))
);
const btnDrucken = $<HTMLButtonElement>('btn-drucken');
btnDrucken.addEventListener('click', () => {
  // Fenster sofort öffnen (sonst blockiert der Browser das Pop-up), PDF danach hineinladen
  const w = window.open('', '_blank');
  void mitKnopf(btnDrucken, async () => {
    try {
      const blob = await pdfBlob();
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url;
      else herunterladen(blob, dateiName(aktiv, '.pdf'));
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) {
      w?.close();
      throw e;
    }
  });
});

const btnDatei = $<HTMLButtonElement>('btn-datei');
btnDatei.addEventListener('click', () => void mitKnopf(btnDatei, async () => herunterladen(await dateiBlob(), dateiName(aktiv, '.etb.json'))));

// Teilen über das Teilen-Menü des Geräts (Web Share API).
// Zwei Stolpersteine: (1) navigator.share() muss unmittelbar aus dem Klick heraus aufgerufen werden –
// wird die Datei erst danach (asynchron) erzeugt, lehnt der Browser mit „Permission denied“ ab.
// Deshalb wird die Datei vorab vorbereitet. (2) Chrome & Co. teilen nur bestimmte Dateitypen;
// .json gehört nicht dazu, Text (.txt) schon. Der Inhalt ist in beiden Fällen dieselbe ETB-Datei.

const teilenMoeglich = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

function teilbareDatei(blob: Blob, basisName: string): File | null {
  if (!teilenMoeglich) return null;
  const kandidaten = [
    new File([blob], basisName + '.etb.json', { type: 'application/json' }),
    new File([blob], basisName + '.etb.txt', { type: 'text/plain' }),
  ];
  for (const f of kandidaten) {
    try {
      if (navigator.canShare({ files: [f] })) return f;
    } catch {
      /* nächster Versuch */
    }
  }
  return null;
}

const dateiTeilbar = ((): boolean => {
  try {
    return !!teilbareDatei(new Blob(['{}']), 'test');
  } catch {
    return false;
  }
})();

/** Vorbereitete ETB-Datei je Stand (Kennung + letzte Prüfsumme) */
let vorbereitet: { schluessel: string; blob: Promise<Blob> } | null = null;
const standSchluessel = (etb: Etb): string => `${etb.id}:${etb.eintraege.length}:${etb.eintraege.at(-1)?.h ?? ''}`;

function dateiVorbereiten(): Promise<Blob> {
  const schluessel = standSchluessel(aktiv);
  if (vorbereitet?.schluessel !== schluessel) {
    const blob = dateiErzeugen([aktiv]).then((r) => r.blob);
    vorbereitet = { schluessel, blob };
    blob.catch(() => {
      if (vorbereitet?.schluessel === schluessel) vorbereitet = null;
    });
  }
  return vorbereitet.blob;
}

let fertigeDatei: { schluessel: string; blob: Blob } | null = null;
/** Datei im Hintergrund erzeugen, damit sie beim Klick sofort bereitsteht. */
function teilenVorbereiten(): void {
  if (!dateiTeilbar || !aktiv.eintraege.length) return;
  const schluessel = standSchluessel(aktiv);
  if (fertigeDatei?.schluessel === schluessel) return;
  dateiVorbereiten()
    .then((blob) => {
      if (standSchluessel(aktiv) === schluessel) fertigeDatei = { schluessel, blob };
    })
    .catch(() => undefined);
}

function dateiSpeichernMitHinweis(blob: Blob, grund?: string): void {
  herunterladen(blob, dateiName(aktiv, '.etb.json'));
  melden(
    (grund ? grund + ' ' : '') + 'ETB-Datei gespeichert – jetzt an das andere Gerät weitergeben (z. B. E-Mail, Messenger, USB-Stick).',
    7000
  );
}

/** ETB-Datei über das Teilen-Menü des Geräts weitergeben, sonst herunterladen. Muss direkt im Klick aufgerufen werden. */
function dateiTeilenOderSpeichern(): Promise<void> {
  const schluessel = standSchluessel(aktiv);
  const basisName = dateiName(aktiv, '');
  const titel = `Einsatztagebuch – ${aktiv.einsatz}`;
  const bereit = fertigeDatei?.schluessel === schluessel ? fertigeDatei.blob : null;
  const datei = bereit ? teilbareDatei(bereit, basisName) : null;
  if (datei) {
    // ohne vorheriges await – sonst verfällt die Nutzeraktion
    return navigator.share({ files: [datei], title: titel }).catch((e: unknown) => {
      const name = (e as Error).name;
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError' || name === 'DataError' || name === 'TypeError') {
        dateiSpeichernMitHinweis(bereit as Blob, 'Teilen wurde vom Browser abgelehnt.');
        return;
      }
      throw e;
    });
  }
  // Datei noch nicht fertig oder Teilen nicht möglich → erzeugen und speichern
  return dateiVorbereiten().then((blob) =>
    dateiSpeichernMitHinweis(blob, dateiTeilbar ? 'Die Datei war noch nicht fertig vorbereitet.' : undefined)
  );
}

const btnDateiTeilen = $<HTMLButtonElement>('btn-datei-teilen');
btnDateiTeilen.hidden = !dateiTeilbar;
btnDateiTeilen.addEventListener('click', () => void mitKnopf(btnDateiTeilen, dateiTeilenOderSpeichern));
btnDateiTeilen.addEventListener('pointerenter', teilenVorbereiten);
const btnTeilenDatei = $<HTMLButtonElement>('btn-teilen-datei');
btnTeilenDatei.textContent = dateiTeilbar ? '↗ ETB-Datei teilen (mit allen Anlagen)' : '⤓ ETB-Datei speichern (mit allen Anlagen)';
btnTeilenDatei.addEventListener('click', () => void mitKnopf(btnTeilenDatei, dateiTeilenOderSpeichern));

$('btn-teilen').addEventListener('click', () => {
  try {
    teilenOeffnen();
  } catch (e) {
    fehler(e);
  }
});
$('qr-zurueck').addEventListener('click', () => {
  qrIndex = (qrIndex - 1 + qrCodes.length) % qrCodes.length;
  qrZeigen();
});
$('qr-weiter').addEventListener('click', () => {
  qrIndex = (qrIndex + 1) % qrCodes.length;
  qrZeigen();
});
$('btn-link-kopieren').addEventListener('click', () => {
  const t = $<HTMLTextAreaElement>('link').value;
  navigator.clipboard.writeText(t).then(
    () => melden('Link kopiert.'),
    () => {
      $<HTMLTextAreaElement>('link').select();
      melden('Bitte den markierten Link kopieren.');
    }
  );
});
const btnLinkTeilen = $<HTMLButtonElement>('btn-link-teilen');
btnLinkTeilen.hidden = !('share' in navigator);
btnLinkTeilen.addEventListener('click', () => {
  navigator.share({ title: `Einsatztagebuch – ${aktiv.einsatz}`, url: $<HTMLTextAreaElement>('link').value }).catch(() => undefined);
});
const btnQrPng = $<HTMLButtonElement>('btn-qr-png');
btnQrPng.addEventListener('click', () =>
  void mitKnopf(btnQrPng, () =>
    qrPngSpeichern(qrCodes[qrIndex] ?? '', dateiName(aktiv, qrCodes.length > 1 ? `_QR_${qrIndex + 1}von${qrCodes.length}.png` : '_QR.png'))
  )
);
const btnQrPdf = $<HTMLButtonElement>('btn-qr-pdf');
btnQrPdf.addEventListener('click', () =>
  void mitKnopf(btnQrPdf, async () => {
    const bytes = await qrPdf(qrCodes, `Einsatztagebuch – ${aktiv.einsatz}`);
    herunterladen(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), dateiName(aktiv, '_QR-Codes.pdf'));
  })
);

$('btn-uebergabe').addEventListener('click', () => uebergabeOeffnen('uebergabe'));
$('btn-abschluss').addEventListener('click', () => uebergabeOeffnen('abschluss'));
$('ue-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-uebergabe').close());
const btnUeOk = $<HTMLButtonElement>('ue-ok');
btnUeOk.addEventListener('click', () => void mitKnopf(btnUeOk, uebergabeEintragen));
document.querySelectorAll<HTMLButtonElement>('[data-sig-leeren]').forEach((b) =>
  b.addEventListener('click', () => (b.dataset.sigLeeren === '1' ? pad1 : pad2).loeschen())
);

$('btn-loeschen').addEventListener('click', () => {
  $('loeschen-name').textContent = aktiv.einsatz || '(ohne Bezeichnung)';
  $<HTMLDialogElement>('dlg-loeschen').showModal();
});
$('loeschen-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-loeschen').close());
$('loeschen-sichern').addEventListener('click', () => btnDatei.click());
$('loeschen-ok').addEventListener('click', () => {
  speicher.loesche(aktiv.id);
  localStorage.removeItem(ENTWURF(aktiv.id));
  $<HTMLDialogElement>('dlg-loeschen').close();
  void speicher.anlagenAufraeumen().catch(() => undefined);
  const rest = speicher.alle();
  const naechstes = rest[0] ?? speicher.leer();
  if (!rest.length) speicher.speichere(naechstes);
  laden(naechstes.id);
  melden('Einsatztagebuch gelöscht.');
});

const btnAlle = $<HTMLButtonElement>('btn-alle-sichern');
btnAlle.addEventListener('click', () =>
  void mitKnopf(btnAlle, async () => {
    const { blob } = await dateiErzeugen(speicher.alle());
    herunterladen(blob, `ETB_Sicherung_${datumTaktisch(new Date())}.etb.json`);
  })
);
$<HTMLInputElement>('datei-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) dateiEinlesen(datei).catch(fehler);
});

$<HTMLInputElement>('anl-nachladen-datei').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) anlagenNachladen(datei).catch(fehler);
});

$('btn-qr-lesen').addEventListener('click', qrLesenOeffnen);
$('qrl-kamera-btn').addEventListener('click', () => {
  if (leser.aktiv) {
    leserStoppen();
    return;
  }
  $('qrl-kamera').hidden = false;
  $('qrl-kamera-btn').textContent = '■ Kamera stoppen';
  leser.starten().catch((e: unknown) => {
    leserStoppen();
    qrlStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), true);
  });
});
$<HTMLInputElement>('qrl-datei').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const dateien = [...(input.files ?? [])];
  input.value = '';
  void (async () => {
    for (const d of dateien) {
      const t = await codeAusDatei(d).catch(() => null);
      if (t) codeVerarbeiten(t);
      else qrlStatus(`In „${d.name}“ wurde kein QR-Code gefunden.`, true);
    }
  })();
});
// ---------- Handy als Scanner (PC-Seite) ----------

let empfaenger: Empfaenger | null = null;

function handyStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('qrl-handy-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function handyBeenden(): void {
  empfaenger?.beenden();
  empfaenger = null;
  $('qrl-handy').hidden = true;
  $('qrl-handy-btn').hidden = false;
}

async function handyKoppeln(): Promise<void> {
  if (leser.aktiv) leserStoppen();
  $('qrl-handy').hidden = false;
  $('qrl-handy-btn').hidden = true;
  $('qrl-handy-qr').innerHTML = '';
  handyStatus('Verbindung wird vorbereitet …');
  try {
    empfaenger = await empfangen({
      verbunden: (geraet) => handyStatus(`✓ Handy verbunden (${geraet}) – QR-Codes jetzt mit dem Handy scannen.`, 'ok'),
      getrennt: () => handyStatus('Handy getrennt. Zum erneuten Verbinden den Code noch einmal scannen.'),
      fehler: (t) => handyStatus(t, 'fehler'),
      code: (text) => {
        letzterCode = '';
        codeVerarbeiten(text);
        const st = $('qrl-status');
        return { ok: !st.classList.contains('fehler'), text: st.textContent || 'Übertragen.' };
      },
    });
    $('qrl-handy-qr').innerHTML = qrSvg(scannerAdresse(empfaenger.kennung));
    handyStatus('Warte auf das Handy …');
  } catch (e) {
    handyStatus(e instanceof Error ? e.message : String(e), 'fehler');
  }
}

$('qrl-handy-btn').addEventListener('click', () => void handyKoppeln());
$('qrl-handy-ende').addEventListener('click', handyBeenden);

// ---------- Scanner-Modus (Handy-Seite) ----------

let sender: Sender | null = null;
let fsLeser: KameraLeser | null = null;
let fsLetzter = '';

function fsStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('fs-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function fsKameraStarten(): void {
  if (!fsLeser || fsLeser.aktiv) return;
  $('fs-kamera').hidden = false;
  $('fs-kamera-btn').hidden = true;
  fsLeser.starten().catch((e: unknown) => {
    $('fs-kamera').hidden = true;
    $('fs-kamera-btn').hidden = false;
    fsStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), 'fehler');
  });
}

function scannerModus(kennung: string): void {
  const dlg = $<HTMLDialogElement>('dlg-fernscanner');
  dlg.showModal();
  fsLeser = new KameraLeser($<HTMLVideoElement>('fs-video'), (text) => {
    if (text === fsLetzter || !sender) return;
    fsLetzter = text;
    sender.senden(text);
    fsStatus('Gesendet – warte auf den PC …');
  });
  verbinden(kennung, {
    verbunden: () => {
      fsStatus('✓ Mit dem PC verbunden – QR-Code vor die Kamera halten.', 'ok');
      fsKameraStarten();
    },
    getrennt: () => {
      fsStatus('Verbindung zum PC beendet.', 'fehler');
      fsLeser?.stoppen();
    },
    fehler: (t) => fsStatus(t, 'fehler'),
    antwort: (ok, text) => {
      fsStatus(`${ok ? '✓' : '⚠'} PC: ${text}`, ok ? 'ok' : 'fehler');
      $('fs-liste').insertAdjacentHTML('afterbegin', `<li>${ok ? '✓' : '⚠'} <span>${esc(text)}</span></li>`);
      if (navigator.vibrate) navigator.vibrate(ok ? 80 : [60, 60, 60]);
      // nach einem Fehler denselben Code nach kurzer Pause erneut annehmen; erfolgreich gelesene nicht doppelt senden
      if (!ok) setTimeout(() => (fsLetzter = ''), 2500);
    },
  })
    .then((s) => (sender = s))
    .catch((e: unknown) => fsStatus(e instanceof Error ? e.message : String(e), 'fehler'));
}

$('fs-kamera-btn').addEventListener('click', fsKameraStarten);
$('fs-ende').addEventListener('click', () => {
  fsLeser?.stoppen();
  sender?.beenden();
  sender = null;
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLDialogElement>('dlg-fernscanner').close();
});
$<HTMLDialogElement>('dlg-fernscanner').addEventListener('cancel', (ev) => ev.preventDefault());

const dlgQr = $<HTMLDialogElement>('dlg-qr-lesen');
dlgQr.addEventListener('close', () => {
  leserStoppen();
  handyBeenden();
});
$('qrl-abbrechen').addEventListener('click', () => dlgQr.close());
$('qrl-uebernehmen').addEventListener('click', () => {
  void (async () => {
    const meldungen: string[] = [];
    for (const e of gefunden.values()) meldungen.push(await uebernehmen(e));
    dlgQr.close();
    melden(meldungen.join(' '), 7000);
  })().catch(fehler);
});

// Uhr im Formular (zeigt, welche Datum-Zeit-Gruppe der nächste Eintrag erhält)
const uhr = (): void => {
  $('neu-uhr').innerHTML = zeitHtml(new Date().toISOString());
};
uhr();
setInterval(uhr, 1000);

// ---------- Start ----------

function start(): void {
  const liste = speicher.alle();
  const gemerkt = localStorage.getItem(AKTIV_SCHLUESSEL);
  let etb = liste.find((e) => e.id === gemerkt) ?? liste[0];
  if (!etb) {
    etb = speicher.leer();
    speicher.speichere(etb);
  }
  aktiv = etb;
  laden(etb.id);

  // Handy als Scanner für einen PC: #scanner=…
  const scannerKennung = scannerKennungAusAdresse(location.hash);
  if (scannerKennung) scannerModus(scannerKennung);

  // Für die Apps „Meldung“, „Atemschutzüberwachung“ und „Einsatzauftrag“ erreichbar sein (Issue #11)
  tabBereit();

  // Verbundene Geräte und Posteingang (Issue #14)
  geraeteVerbinden({ einsatz: () => aktiv.einsatz, dokument: postAnnehmen, melden });
  void postRendern().catch(fehler);
  // Wird ein bereits offener, von einer dieser Apps geöffneter Tab erneut angesteuert, ändert sich nur der Teil hinter „#“
  const empfangsQuelle = (): Quelle | null => (Object.keys(QUELLE) as Quelle[]).find((q) => location.hash === `#${q}-empfang`) ?? null;
  window.addEventListener('hashchange', () => {
    const q = empfangsQuelle();
    if (!q) return;
    history.replaceState(null, '', location.pathname + location.search);
    uebernahmeEmpfangen(q);
  });

  // Übergabe aus einer dieser Apps in einem neu geöffneten Tab: #meldung-empfang, #atemschutz-empfang, #einsatzauftrag-empfang
  const quelleStart = empfangsQuelle();
  if (quelleStart) {
    const quelle: Quelle = quelleStart;
    history.replaceState(null, '', location.pathname + location.search);
    uebernahmeEmpfangen(quelle);
  }

  // Weitergabe per Link: #e=… (komplett) oder #q=… (Teil eines mehrteiligen QR-Codes)
  const hash = location.hash;
  if (/#[eq]=/.test(hash)) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const g = lesen(hash);
      if (g.art === 'etb') uebernehmen(g.etb).then((t) => melden(t, 7000), fehler);
      else {
        qrLesenOeffnen();
        teilAufnehmen(g.teil);
      }
    } catch (e) {
      fehler(e);
    }
  }
  // verwaiste Anlagen (z. B. aus nicht eingetragenen Entwürfen) entfernen
  void speicher.anlagenAufraeumen().catch(() => undefined);
}

start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
}
