// Reine Fachlogik der Umfrageplanung.
// Kennt weder Oberfläche noch Plattform und ist mit `node --test` testbar.
// Begriffe gemäß CONTEXT.md.

export type Auswahlmodus = "einzel" | "mehrfach";
export type Sichtbarkeit = "offen" | "verdeckt";
export type Zustand = "laufend" | "beendet";

export interface Option {
  id: string;
  text: string;
}

export interface Umfrage {
  titel: string;
  beschreibung: string;
  optionen: Option[];
  auswahlmodus: Auswahlmodus;
  sichtbarkeit: Sichtbarkeit;
  /** Automatisches Ende als ISO-Zeitpunkt (UTC); null = ohne zeitliche Begrenzung. */
  faelligAm: string | null;
  /** Manuelles Ende durch den Ersteller; beim Wiederöffnen null. */
  beendetAm: string | null;
  erstelltAm: string;
  geaendertAm: string;
}

/** Adresse einer Umfrage: Ersteller und Umfrage-ID. */
export interface UmfrageRef {
  erstellerId: string;
  umfrageId: string;
}

/** Eine Stimme eines Teilnehmers in einer Umfrage. */
export interface Stimme {
  teilnehmerId: string;
  optionen: string[];
  geaendertAm: string;
}

/** Dokument `stimmen/<teilnehmerId>`: alle Stimmen einer Person. */
export interface StimmenDokument {
  umfragen: string[];
  auswahl: Record<string, { optionen: string[]; geaendertAm: string }>;
}

export const GRENZEN = {
  titel: 120,
  beschreibung: 1000,
  optionText: 120,
  optionenMin: 2,
  optionenMax: 50,
} as const;

// ---------------------------------------------------------------------------
// Zustand

/** Der frühere Zeitpunkt aus `beendetAm` und `faelligAm`, oder null. */
export function endzeit(u: Pick<Umfrage, "beendetAm" | "faelligAm">): Date | null {
  const zeiten = [u.beendetAm, u.faelligAm]
    .filter((z): z is string => typeof z === "string")
    .map((z) => new Date(z).getTime())
    .filter((t) => !Number.isNaN(t));
  if (zeiten.length === 0) return null;
  return new Date(Math.min(...zeiten));
}

/** „beendet“, wenn manuell beendet oder das Fälligkeitsdatum erreicht ist. */
export function zustand(u: Pick<Umfrage, "beendetAm" | "faelligAm">, jetzt: Date): Zustand {
  const ende = endzeit(u);
  return ende !== null && ende.getTime() <= jetzt.getTime() ? "beendet" : "laufend";
}

// ---------------------------------------------------------------------------
// Validierung

export type Feld = "titel" | "beschreibung" | "optionen" | "auswahlmodus" | "sichtbarkeit" | "faelligAm";
export type Fehler = Partial<Record<Feld, string>>;

export interface Entwurf {
  titel: string;
  beschreibung: string;
  optionen: string[];
  faelligAm: string | null;
}

/** Entfernt Leerzeichen am Rand und leere Zeilen. */
export function bereinigeOptionen(texte: string[]): string[] {
  return texte.map((t) => t.trim()).filter((t) => t.length > 0);
}

function normalisiert(text: string): string {
  return text.trim().toLocaleLowerCase("de-DE");
}

export function validiereUmfrage(e: Entwurf, jetzt: Date): Fehler {
  const fehler: Fehler = {};
  const titel = e.titel.trim();
  if (titel.length === 0) fehler.titel = "Bitte einen Titel eingeben.";
  else if (titel.length > GRENZEN.titel) fehler.titel = `Höchstens ${GRENZEN.titel} Zeichen.`;

  if (e.beschreibung.trim().length > GRENZEN.beschreibung) {
    fehler.beschreibung = `Höchstens ${GRENZEN.beschreibung} Zeichen.`;
  }

  const optionen = e.optionen.map((o) => o.trim());
  if (optionen.length < GRENZEN.optionenMin) {
    fehler.optionen = "Mindestens zwei Optionen angeben.";
  } else if (optionen.length > GRENZEN.optionenMax) {
    fehler.optionen = `Höchstens ${GRENZEN.optionenMax} Optionen.`;
  } else if (optionen.some((o) => o.length === 0)) {
    fehler.optionen = "Optionen dürfen nicht leer sein.";
  } else if (optionen.some((o) => o.length > GRENZEN.optionText)) {
    fehler.optionen = `Jede Option höchstens ${GRENZEN.optionText} Zeichen.`;
  } else {
    const gesehen = new Set<string>();
    for (const o of optionen) {
      const n = normalisiert(o);
      if (gesehen.has(n)) {
        fehler.optionen = `Die Option „${o}“ kommt doppelt vor.`;
        break;
      }
      gesehen.add(n);
    }
  }

  if (e.faelligAm !== null) {
    const t = new Date(e.faelligAm).getTime();
    if (Number.isNaN(t)) fehler.faelligAm = "Bitte ein gültiges Datum und eine Uhrzeit eingeben.";
    else if (t <= jetzt.getTime()) fehler.faelligAm = "Das Fälligkeitsdatum muss in der Zukunft liegen.";
  }
  return fehler;
}

export function hatFehler(f: Fehler): boolean {
  return Object.keys(f).length > 0;
}

// ---------------------------------------------------------------------------
// Änderungen durch den Ersteller

function gleicheOptionen(a: Option[], b: Option[]): boolean {
  return a.length === b.length && a.every((o, i) => o.id === b[i]?.id && o.text === b[i]?.text);
}

/**
 * Prüft Änderungen des Erstellers an einer Umfrage mit vorhandenen Stimmen.
 * - Optionen sind ab der ersten Stimme fest (gesperrte Struktur).
 * - Der Auswahlmodus bleibt änderbar. Einzel → mehrfach geht immer; mehrfach → einzel nur,
 *   solange keine Stimme mehr als eine Option enthält, sonst würden Stimmen ungültig.
 * - Die Sichtbarkeit darf nach der ersten Stimme nur von offen auf verdeckt wechseln.
 * Liefert Fehler je Feld (leer = erlaubt).
 */
export function erlaubteAenderungen(
  alt: Pick<Umfrage, "optionen" | "auswahlmodus" | "sichtbarkeit">,
  neu: Pick<Umfrage, "optionen" | "auswahlmodus" | "sichtbarkeit">,
  stimmen: { optionen: string[] }[],
): Fehler {
  const fehler: Fehler = {};
  if (stimmen.length === 0) return fehler;
  if (!gleicheOptionen(alt.optionen, neu.optionen)) {
    fehler.optionen = "Optionen können nach der ersten Stimme nicht mehr geändert werden.";
  }
  if (alt.auswahlmodus === "mehrfach" && neu.auswahlmodus === "einzel") {
    const mehrere = stimmen.filter((s) => s.optionen.length > 1).length;
    if (mehrere > 0) {
      fehler.auswahlmodus = mehrere === 1
        ? "Eine Person hat mehrere Optionen gewählt. Ein Wechsel zur Einzelauswahl würde diese Stimme ungültig machen."
        : `${mehrere} Personen haben mehrere Optionen gewählt. Ein Wechsel zur Einzelauswahl würde diese Stimmen ungültig machen.`;
    }
  }
  if (alt.sichtbarkeit === "verdeckt" && neu.sichtbarkeit === "offen") {
    fehler.sichtbarkeit = "Nach der ersten Stimme kann eine verdeckte Umfrage nicht mehr offen werden.";
  }
  return fehler;
}

/** Wieder öffnen verlangt ein Fälligkeitsdatum in der Zukunft oder keines. */
export function pruefeWiederOeffnen(faelligAm: string | null, jetzt: Date): string | null {
  if (faelligAm === null) return null;
  const t = new Date(faelligAm).getTime();
  if (Number.isNaN(t)) return "Bitte ein gültiges Datum und eine Uhrzeit eingeben.";
  if (t <= jetzt.getTime()) return "Das neue Fälligkeitsdatum muss in der Zukunft liegen.";
  return null;
}

// ---------------------------------------------------------------------------
// Stimmen und Auswertung

/** Passt die Auswahl zum Auswahlmodus, gibt es alle Optionen, liegt sie vor der Endzeit? */
export function gueltigeStimme(
  u: Pick<Umfrage, "optionen" | "auswahlmodus" | "beendetAm" | "faelligAm">,
  auswahl: { optionen: unknown; geaendertAm: unknown },
): boolean {
  if (!Array.isArray(auswahl.optionen)) return false;
  const ids = auswahl.optionen;
  if (ids.length === 0) return false;
  if (u.auswahlmodus === "einzel" && ids.length !== 1) return false;
  if (new Set(ids).size !== ids.length) return false;
  const vorhanden = new Set(u.optionen.map((o) => o.id));
  if (!ids.every((id) => typeof id === "string" && vorhanden.has(id))) return false;
  if (typeof auswahl.geaendertAm !== "string") return false;
  const t = new Date(auswahl.geaendertAm).getTime();
  if (Number.isNaN(t)) return false;
  const ende = endzeit(u);
  return ende === null || t <= ende.getTime();
}

export interface Auswertung {
  /** Summe der Stimmen je Option-ID. */
  summen: Record<string, number>;
  /** Teilnehmer-IDs je Option-ID. */
  waehler: Record<string, string[]>;
  /** Alle Teilnehmer mit gültiger Stimme. */
  teilnehmer: string[];
}

export function auswerten(u: Umfrage, stimmen: Stimme[]): Auswertung {
  const summen: Record<string, number> = {};
  const waehler: Record<string, string[]> = {};
  for (const o of u.optionen) {
    summen[o.id] = 0;
    waehler[o.id] = [];
  }
  const teilnehmer: string[] = [];
  const gezaehlt = new Set<string>();
  for (const s of stimmen) {
    if (gezaehlt.has(s.teilnehmerId)) continue;
    if (!gueltigeStimme(u, s)) continue;
    gezaehlt.add(s.teilnehmerId);
    teilnehmer.push(s.teilnehmerId);
    for (const id of s.optionen) {
      summen[id] = (summen[id] ?? 0) + 1;
      (waehler[id] ??= []).push(s.teilnehmerId);
    }
  }
  return { summen, waehler, teilnehmer };
}

export interface Sicht {
  summen: Record<string, number>;
  /** null, wenn Namen für diesen Betrachter verborgen sind. */
  waehler: Record<string, string[]> | null;
  teilnehmer: string[] | null;
  anzahlTeilnehmer: number;
  /** Hinweis „der Ersteller sieht deine Wahl“ anzeigen. */
  hinweisVerdeckt: boolean;
}

/** Filtert die Auswertung gemäß Sichtbarkeit; der Ersteller bekommt alles. */
export function sichtFuer(
  a: Auswertung,
  u: Pick<Umfrage, "sichtbarkeit">,
  erstellerId: string,
  betrachterId: string,
): Sicht {
  const istErsteller = erstellerId === betrachterId;
  const namenSichtbar = istErsteller || u.sichtbarkeit === "offen";
  return {
    summen: a.summen,
    waehler: namenSichtbar ? a.waehler : null,
    teilnehmer: namenSichtbar ? a.teilnehmer : null,
    anzahlTeilnehmer: a.teilnehmer.length,
    hinweisVerdeckt: !istErsteller && u.sichtbarkeit === "verdeckt",
  };
}

/** Stimmen einer Umfrage aus den Stimmen-Dokumenten aller Personen herauslösen. */
export function stimmenFuer(
  schluesselUmfrage: string,
  dokumente: { teilnehmerId: string; daten: unknown }[],
): Stimme[] {
  const ergebnis: Stimme[] = [];
  for (const d of dokumente) {
    const daten = d.daten as Partial<StimmenDokument> | undefined;
    const eintrag = daten?.auswahl?.[schluesselUmfrage];
    if (!eintrag || typeof eintrag !== "object") continue;
    ergebnis.push({
      teilnehmerId: d.teilnehmerId,
      optionen: Array.isArray(eintrag.optionen) ? eintrag.optionen : [],
      geaendertAm: typeof eintrag.geaendertAm === "string" ? eintrag.geaendertAm : "",
    });
  }
  return ergebnis;
}

// ---------------------------------------------------------------------------
// Stimmen-Dokument einer Person verändern (unveränderlich, liefert Kopien)

export function leeresStimmenDokument(): StimmenDokument {
  return { umfragen: [], auswahl: {} };
}

/** Liest ein Dokument aus der Ablage robust ein. */
export function leseStimmenDokument(daten: unknown): StimmenDokument {
  const d = (daten ?? {}) as Partial<StimmenDokument>;
  const auswahl: StimmenDokument["auswahl"] = {};
  if (d.auswahl && typeof d.auswahl === "object") {
    for (const [k, v] of Object.entries(d.auswahl)) {
      if (v && Array.isArray(v.optionen) && typeof v.geaendertAm === "string") {
        auswahl[k] = { optionen: v.optionen.filter((x) => typeof x === "string"), geaendertAm: v.geaendertAm };
      }
    }
  }
  return { umfragen: Object.keys(auswahl), auswahl };
}

export function stimmeSetzen(
  doc: StimmenDokument,
  schluesselUmfrage: string,
  optionen: string[],
  jetzt: Date,
): StimmenDokument {
  const auswahl = { ...doc.auswahl, [schluesselUmfrage]: { optionen: [...optionen], geaendertAm: jetzt.toISOString() } };
  return { umfragen: Object.keys(auswahl), auswahl };
}

export function stimmeEntfernen(doc: StimmenDokument, schluesselUmfrage: string): StimmenDokument {
  const auswahl = { ...doc.auswahl };
  delete auswahl[schluesselUmfrage];
  return { umfragen: Object.keys(auswahl), auswahl };
}

// ---------------------------------------------------------------------------
// Umfragelink

export function schluessel(ref: UmfrageRef): string {
  return `${ref.erstellerId}~${ref.umfrageId}`;
}

export function schluesselLesen(s: string): UmfrageRef | null {
  const i = s.lastIndexOf("~");
  if (i <= 0 || i === s.length - 1) return null;
  return { erstellerId: s.slice(0, i), umfrageId: s.slice(i + 1) };
}

function zuHex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("");
}

function ausHex(hex: string): string | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const UMFRAGE_ID = /^[a-z0-9]{10}$/;

/** Anker ohne `#`: `u-<erstellerId hex>-<umfrageId>`. */
export function linkKodieren(ref: UmfrageRef): string {
  return `u-${zuHex(ref.erstellerId)}-${ref.umfrageId}`;
}

/** Zerlegt einen Anker (mit oder ohne `#`). */
export function linkLesen(anker: string): UmfrageRef | null {
  const m = /^#?u-([0-9a-f]+)-([a-z0-9]+)$/.exec(anker.trim());
  if (!m || !m[1] || !m[2] || !UMFRAGE_ID.test(m[2])) return null;
  const erstellerId = ausHex(m[1]);
  return erstellerId ? { erstellerId, umfrageId: m[2] } : null;
}

/** 10 zufällige Zeichen aus a–z und 0–9. */
export function neueUmfrageId(zufall: (n: number) => Uint8Array = zufallsBytes): string {
  const zeichen = "abcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  // Verwerfen statt Modulo, damit alle Zeichen gleich wahrscheinlich sind.
  while (id.length < 10) {
    for (const b of zufall(16)) {
      if (b < 252 && id.length < 10) id += zeichen[b % 36];
    }
  }
  return id;
}

/** Kurze, innerhalb einer Umfrage eindeutige Options-ID. */
export function neueOptionId(vorhanden: Iterable<string>): string {
  const belegt = new Set(vorhanden);
  let n = 1;
  while (belegt.has(`o${n}`)) n++;
  return `o${n}`;
}

function zufallsBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

// ---------------------------------------------------------------------------
// Zeit: Eingabe und Anzeige in deutscher Zeit (Europe/Berlin), Speicherung in UTC

const ZONE = "Europe/Berlin";

/** Abstand Berlin − UTC in Minuten zum Zeitpunkt `d`. */
function berlinVersatzMinuten(d: Date): number {
  const teile = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(d);
  const wert = (typ: string) => Number(teile.find((t) => t.type === typ)?.value);
  const alsUtc = Date.UTC(wert("year"), wert("month") - 1, wert("day"), wert("hour"), wert("minute"));
  const ohneSekunden = Math.floor(d.getTime() / 60000) * 60000;
  return Math.round((alsUtc - ohneSekunden) / 60000);
}

/** `2026-12-24`, `23:59` in deutscher Zeit → ISO-Zeitpunkt in UTC; null bei ungültiger Eingabe. */
export function berlinZuUtc(datum: string, zeit: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum);
  const z = /^(\d{2}):(\d{2})$/.exec(zeit);
  if (!d || !z) return null;
  const [j, m, t, h, min] = [d[1], d[2], d[3], z[1], z[2]].map(Number) as [number, number, number, number, number];
  if (m < 1 || m > 12 || t < 1 || t > 31 || h > 23 || min > 59) return null;
  const naiv = Date.UTC(j, m - 1, t, h, min);
  const probe = new Date(naiv);
  if (probe.getUTCDate() !== t) return null; // z. B. 31.02.
  let utc = naiv - berlinVersatzMinuten(probe) * 60000;
  utc = naiv - berlinVersatzMinuten(new Date(utc)) * 60000;
  return new Date(utc).toISOString();
}

/** ISO-Zeitpunkt → Datum und Uhrzeit in deutscher Zeit, passend für Eingabefelder. */
export function utcZuBerlin(iso: string): { datum: string; zeit: string } {
  const d = new Date(iso);
  const teile = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(d);
  const w = (typ: string) => teile.find((t) => t.type === typ)?.value ?? "";
  return { datum: `${w("year")}-${w("month")}-${w("day")}`, zeit: `${w("hour")}:${w("minute")}` };
}

/** Anzeige, z. B. „24.12.2026, 23:59 Uhr“. */
export function formatBerlin(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  const text = new Intl.DateTimeFormat("de-DE", {
    timeZone: ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return `${text} Uhr`;
}

/** Morgen in deutscher Zeit, als Vorschlag für das Fälligkeitsdatum. */
export function vorschlagDatum(jetzt: Date): string {
  return utcZuBerlin(new Date(jetzt.getTime() + 24 * 3600 * 1000).toISOString()).datum;
}
