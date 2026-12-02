// Oberfläche der Umfrageplanung: Navigation, Ansichten und Anbindung an `db` und `user`.

import { ansage, ersetzen, h } from "./dom.ts";
import { umfrageFormular, type FormularWerte } from "./formular.ts";
import { ARTEFAKT_URL } from "./konfig.ts";
import {
  auswerten,
  erlaubteAenderungen,
  formatBerlin,
  hatFehler,
  endzeit,
  leeresStimmenDokument,
  leseStimmenDokument,
  linkKodieren,
  linkLesen,
  neueUmfrageId,
  pruefeWiederOeffnen,
  schluessel,
  schluesselLesen,
  sichtFuer,
  stimmeEntfernen,
  stimmenFuer,
  stimmeSetzen,
  validiereUmfrage,
  zustand,
  berlinZuUtc,
  vorschlagDatum,
  type Fehler,
  type StimmenDokument,
  type Umfrage,
  type UmfrageRef,
} from "./logik.ts";
import { istLokal, ladePlattform, type Benutzer, type Db, type DbFehler } from "./plattform.ts";

// ---------------------------------------------------------------------------
// Zustand der Seite

interface App {
  db: Db;
  user: Benutzer;
  ich: string;
  /** null = Plattform hat nichts gesagt; dann Eingaben anbieten und auf Ablehnung reagieren. */
  darfSchreiben: boolean | null;
  meineStimmen: StimmenDokument;
  meineStimmenGeladen: boolean;
  /** Umfrage, die gerade angelegt wurde: zeigt den Hinweis zum Teilen. */
  frischAngelegt: string | null;
}

let app: App;
const inhalt = document.getElementById("inhalt") as HTMLElement;
let aufraeumen: (() => void)[] = [];
const stimmenBeobachter = new Set<() => void>();

// ---------------------------------------------------------------------------
// Namen

const namen = new Map<string, string>();
async function namenLaden(ids: string[]): Promise<boolean> {
  const fehlend = [...new Set(ids)].filter((id) => !namen.has(id));
  if (fehlend.length === 0) return false;
  try {
    const profile = await app.user.profiles(fehlend);
    for (const id of fehlend) namen.set(id, profile[id]?.name || "Unbekannte Person");
  } catch {
    for (const id of fehlend) namen.set(id, "Unbekannte Person");
  }
  return true;
}
function name(id: string): string {
  if (id === app.ich) return (namen.get(id) ?? "Du") + " (du)";
  return namen.get(id) ?? "…";
}

// ---------------------------------------------------------------------------
// Ablage

const umfragePfad = (ref: UmfrageRef) => `umfragen/${ref.erstellerId}/liste/${ref.umfrageId}`;
const stimmenPfad = (id: string) => `stimmen/${id}`;

function leseUmfrage(daten: Record<string, unknown> | undefined): Umfrage | null {
  if (!daten) return null;
  const d = daten as Partial<Umfrage>;
  if (typeof d.titel !== "string" || !Array.isArray(d.optionen)) return null;
  return {
    titel: d.titel,
    beschreibung: typeof d.beschreibung === "string" ? d.beschreibung : "",
    optionen: d.optionen.filter((o) => o && typeof o.id === "string" && typeof o.text === "string"),
    auswahlmodus: d.auswahlmodus === "mehrfach" ? "mehrfach" : "einzel",
    sichtbarkeit: d.sichtbarkeit === "verdeckt" ? "verdeckt" : "offen",
    faelligAm: typeof d.faelligAm === "string" ? d.faelligAm : null,
    beendetAm: typeof d.beendetAm === "string" ? d.beendetAm : null,
    erstelltAm: typeof d.erstelltAm === "string" ? d.erstelltAm : "",
    geaendertAm: typeof d.geaendertAm === "string" ? d.geaendertAm : "",
  };
}

function fehlerText(e: unknown): string {
  const code = (e as DbFehler | undefined)?.code;
  if (code === "invalid_argument") {
    return "Speichern nicht möglich. Vermutlich fehlt dir die Freigabe als Contributor.";
  }
  if (code === "quota_exceeded") return "Die Ablage ist voll. Bitte wende dich an den Betreiber.";
  if (code === "resource_exhausted") return "Zu viele Anfragen. Bitte kurz warten und erneut versuchen.";
  return "Speichern fehlgeschlagen. Bitte erneut versuchen.";
}

async function mitWiederholung<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if ((e as DbFehler | undefined)?.code !== "unavailable") throw e;
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
    return f();
  }
}

// Schreibzugriffe auf das eigene Stimmen-Dokument nacheinander ausführen.
let stimmenWarteschlange: Promise<unknown> = Promise.resolve();
function meineStimmenAendern(f: (d: StimmenDokument) => StimmenDokument): Promise<void> {
  const lauf = stimmenWarteschlange.then(async () => {
    const neu = f(app.meineStimmen);
    await mitWiederholung(() => app.db.doc(stimmenPfad(app.ich)).set({ ...neu }));
    app.meineStimmen = neu;
    for (const b of stimmenBeobachter) b();
  });
  stimmenWarteschlange = lauf.catch(() => undefined);
  return lauf;
}

// ---------------------------------------------------------------------------
// Umfragelink

function umfragelink(ref: UmfrageRef): string {
  const basis = (istLokal() || !ARTEFAKT_URL ? location.href : ARTEFAKT_URL).split("#")[0];
  return `${basis}#${linkKodieren(ref)}`;
}

async function linkKopieren(ref: UmfrageRef, ziel: HTMLElement): Promise<void> {
  const link = umfragelink(ref);
  try {
    await navigator.clipboard.writeText(link);
    ansage("Umfragelink kopiert. Du kannst ihn jetzt in Teams einfügen.");
  } catch {
    const feld = h("input", { type: "text", readonly: true, value: link, "aria-label": "Umfragelink" });
    ersetzen(ziel, h("p", { class: "klein" }, "Kopieren nicht möglich. Bitte den markierten Link mit Strg+C kopieren."), feld);
    feld.focus();
    feld.select();
  }
}

function teilenKasten(ref: UmfrageRef): HTMLElement {
  const ausweich = h("div");
  return h("div", null,
    h("div", { class: "teilen" },
      h("input", { type: "text", readonly: true, value: umfragelink(ref), "aria-label": "Umfragelink",
        onfocus: (e: Event) => (e.target as HTMLInputElement).select() }),
      h("button", { type: "button", class: "knopf primaer", onclick: () => void linkKopieren(ref, ausweich) }, "Link kopieren")),
    ausweich);
}

// ---------------------------------------------------------------------------
// Bausteine

function zustandsMarke(u: Umfrage, jetzt = new Date()): HTMLElement {
  const z = zustand(u, jetzt);
  return h("span", { class: `marke ${z}` }, z === "laufend" ? "Laufend" : "Beendet");
}

function faelligText(u: Umfrage, jetzt = new Date()): string {
  const ende = endzeit(u);
  if (zustand(u, jetzt) === "beendet" && ende) return `Beendet am ${formatBerlin(ende.toISOString())}`;
  return u.faelligAm ? `Fällig am ${formatBerlin(u.faelligAm)}` : "Ohne Fälligkeitsdatum";
}

/** Startet einen Ladezeit-Wächter: nach 10 s Hinweis, falls bis dahin nichts kam. */
function ladeWaechter(beiZeitueberschreitung: () => void): () => void {
  const t = setTimeout(beiZeitueberschreitung, 10_000);
  return () => clearTimeout(t);
}

function setzeTitel(text: string): void {
  document.title = text ? `${text} · Umfrageplanung` : "Umfrageplanung";
}

// ---------------------------------------------------------------------------
// Ansicht: Meine Umfragen

function ansichtMeine(): void {
  setzeTitel("Meine Umfragen");
  const listeErstellt = h("ul", { class: "liste", "aria-label": "Von mir erstellt" });
  const listeAbgestimmt = h("ul", { class: "liste", "aria-label": "Abgestimmt" });
  const status = h("p", { class: "klein" });
  ersetzen(inhalt,
    h("h1", null, "Meine Umfragen"),
    h("p", { class: "lead" }, "Lege eine Umfrage an, teile den Umfragelink in Teams und sieh das Zwischenergebnis live."),
    h("div", { class: "leiste" }, h("a", { class: "knopf primaer", href: "#neu" }, "Neue Umfrage")),
    status,
    h("section", { class: "abschnitt", "aria-labelledby": "h-erstellt" },
      h("h2", { id: "h-erstellt" }, "Von mir erstellt"), listeErstellt),
    h("section", { class: "abschnitt", "aria-labelledby": "h-abgestimmt" },
      h("h2", { id: "h-abgestimmt" }, "Abgestimmt"), listeAbgestimmt));

  let eigene: { ref: UmfrageRef; u: Umfrage }[] | null = null;
  const fremde = new Map<string, Umfrage | null>(); // Schlüssel → Umfrage (null = gelöscht)

  const eintrag = (ref: UmfrageRef, u: Umfrage) =>
    h("li", null, h("a", { href: "#" + linkKodieren(ref) },
      h("span", { class: "titel" }, u.titel),
      zustandsMarke(u),
      h("span", { class: "meta" },
        faelligText(u),
        ref.erstellerId !== app.ich ? ` · von ${name(ref.erstellerId)}` : "",
        app.meineStimmen.auswahl[schluessel(ref)] ? " · abgestimmt" : "")));

  const sortieren = (a: { u: Umfrage }, b: { u: Umfrage }) => {
    const jetzt = new Date();
    const za = zustand(a.u, jetzt) === "laufend" ? 0 : 1;
    const zb = zustand(b.u, jetzt) === "laufend" ? 0 : 1;
    return za - zb || b.u.erstelltAm.localeCompare(a.u.erstelltAm);
  };

  function zeichnen(): void {
    if (eigene === null) ersetzen(listeErstellt, h("li", { class: "leer" }, "Wird geladen …"));
    else if (eigene.length === 0) ersetzen(listeErstellt, h("li", { class: "leer" }, "Du hast noch keine Umfrage angelegt."));
    else ersetzen(listeErstellt, [...eigene].sort(sortieren).map((e) => eintrag(e.ref, e.u)));

    if (!app.meineStimmenGeladen) {
      ersetzen(listeAbgestimmt, h("li", { class: "leer" }, "Wird geladen …"));
      return;
    }
    const abgestimmt: { ref: UmfrageRef; u: Umfrage }[] = [];
    for (const k of app.meineStimmen.umfragen) {
      const ref = schluesselLesen(k);
      const u = fremde.get(k);
      if (ref && u) abgestimmt.push({ ref, u });
    }
    const offen = app.meineStimmen.umfragen.some((k) => !fremde.has(k));
    if (abgestimmt.length === 0) {
      ersetzen(listeAbgestimmt, h("li", { class: "leer" }, offen ? "Wird geladen …" : "Du hast noch an keiner Umfrage teilgenommen."));
    } else {
      ersetzen(listeAbgestimmt, abgestimmt.sort(sortieren).map((e) => eintrag(e.ref, e.u)));
    }
  }

  // Abgestimmte Umfragen gebündelt einmalig laden, nicht einzeln abonnieren.
  async function fremdeLaden(): Promise<void> {
    const fehlend = app.meineStimmen.umfragen.filter((k) => !fremde.has(k));
    if (fehlend.length === 0) return;
    const ergebnisse = await Promise.all(fehlend.map(async (k) => {
      const ref = schluesselLesen(k);
      if (!ref) return [k, null] as const;
      try {
        const s = await app.db.doc(umfragePfad(ref)).get();
        return [k, s.exists ? leseUmfrage(s.data()) : null, s.metadata.fromCache] as const;
      } catch {
        return [k, undefined] as const;
      }
    }));
    const verwaist: string[] = [];
    for (const [k, u, ausCache] of ergebnisse) {
      if (u === undefined) continue;
      fremde.set(k, u);
      if (u === null && !ausCache) verwaist.push(k);
    }
    await namenLaden(ergebnisse.map(([k]) => schluesselLesen(k)?.erstellerId ?? "").filter(Boolean));
    zeichnen();
    // Stimmen zu gelöschten Umfragen aus dem eigenen Dokument entfernen.
    if (verwaist.length > 0 && app.darfSchreiben !== false) {
      meineStimmenAendern((d) => verwaist.reduce(stimmeEntfernen, d)).catch(() => undefined);
    }
  }

  const stopp = ladeWaechter(() => {
    if (eigene === null) status.textContent = "Deine Umfragen können gerade nicht geladen werden. Die Ansicht aktualisiert sich, sobald die Verbindung steht.";
  });
  const abmelden = app.db.collection(`umfragen/${app.ich}/liste`).onSnapshot((snap) => {
    eigene = snap.docs
      .map((d) => ({ ref: { erstellerId: app.ich, umfrageId: d.id }, u: leseUmfrage(d.data()) }))
      .filter((e): e is { ref: UmfrageRef; u: Umfrage } => e.u !== null);
    if (!snap.metadata.fromCache) { stopp(); status.textContent = ""; }
    zeichnen();
  }, () => {
    stopp();
    status.textContent = "Deine Umfragen konnten nicht geladen werden. Bitte die Seite später erneut öffnen.";
  });

  const beiStimmen = () => { zeichnen(); void fremdeLaden(); };
  stimmenBeobachter.add(beiStimmen);
  const takt = setInterval(zeichnen, 30_000);
  aufraeumen.push(abmelden, stopp, () => stimmenBeobachter.delete(beiStimmen), () => clearInterval(takt));
  void namenLaden([app.ich]);
  zeichnen();
  void fremdeLaden();
}

// ---------------------------------------------------------------------------
// Ansicht: Neue Umfrage

function pruefeFormular(w: FormularWerte, jetzt: Date, datumPruefen = true): Fehler {
  const f = validiereUmfrage({
    titel: w.titel,
    beschreibung: w.beschreibung,
    optionen: w.optionen.map((o) => o.text),
    faelligAm: datumPruefen ? w.faelligAm ?? null : null,
  }, jetzt);
  if (w.faelligAm === undefined) f.faelligAm = "Bitte ein gültiges Datum und eine Uhrzeit eingeben.";
  return f;
}

function ansichtNeu(): void {
  setzeTitel("Neue Umfrage");
  const hinweis = app.darfSchreiben === false
    ? h("div", { class: "hinweis wichtig" }, h("b", null, "Anlegen nicht möglich"),
      h("p", null, "Du hast für die Umfrageplanung nur Lesezugriff. Bitte den Betreiber um die Freigabe als Contributor."))
    : null;
  const formular = umfrageFormular({
    gesperrt: false,
    absendenText: "Umfrage anlegen",
    async absenden(w) {
      const jetzt = new Date();
      const f = pruefeFormular(w, jetzt);
      if (hatFehler(f)) return f;
      const ref: UmfrageRef = { erstellerId: app.ich, umfrageId: neueUmfrageId() };
      const u: Umfrage = {
        titel: w.titel.trim(),
        beschreibung: w.beschreibung.trim(),
        optionen: w.optionen,
        auswahlmodus: w.auswahlmodus,
        sichtbarkeit: w.sichtbarkeit,
        faelligAm: w.faelligAm ?? null,
        beendetAm: null,
        erstelltAm: jetzt.toISOString(),
        geaendertAm: jetzt.toISOString(),
      };
      try {
        await mitWiederholung(() => app.db.doc(umfragePfad(ref)).set({ ...u }));
      } catch (e) {
        if ((e as DbFehler | undefined)?.code === "invalid_argument") app.darfSchreiben = false;
        ansage(fehlerText(e));
        return null;
      }
      app.frischAngelegt = schluessel(ref);
      location.hash = linkKodieren(ref);
      return null;
    },
    abbrechen: () => { location.hash = "meine"; },
  });
  ersetzen(inhalt,
    h("a", { class: "zurueck", href: "#meine" }, "← Meine Umfragen"),
    h("h1", null, "Neue Umfrage"),
    h("p", { class: "lead" }, "Nach dem Anlegen bekommst du den Umfragelink zum Teilen in Teams."),
    hinweis,
    formular);
  (formular.querySelector("input") as HTMLInputElement | null)?.focus();
}

// ---------------------------------------------------------------------------
// Ansicht: Umfrage

type Modus = "normal" | "bearbeiten" | "oeffnen" | "loeschen";

function ansichtUmfrage(ref: UmfrageRef): void {
  const key = schluessel(ref);
  const istErsteller = ref.erstellerId === app.ich;
  let umfrage: Umfrage | null = null;
  let geladen = false;
  let stimmenDocs: { teilnehmerId: string; daten: unknown }[] = [];
  let stimmenGeladen = false;
  let modus: Modus = "normal";
  /** Auswahl, die noch nicht gespeichert ist; null = gespeicherte Stimme zeigen. */
  let entwurf: Set<string> | null = null;
  let speichert = false;

  const kopf = h("div");
  const abstimmen = h("section", { "aria-labelledby": "h-abstimmen" });
  const ergebnis = h("section", { "aria-labelledby": "h-ergebnis" });
  const verwaltung = h("section", { class: "abschnitt", "aria-labelledby": "h-verwaltung", hidden: !istErsteller });
  const meldung = h("p", { class: "klein" });
  ersetzen(inhalt,
    h("a", { class: "zurueck", href: "#meine" }, "← Meine Umfragen"),
    meldung, kopf,
    h("div", { class: "zwei" }, abstimmen, ergebnis),
    verwaltung);
  ersetzen(kopf, h("p", { class: "laden" }, "Umfrage wird geladen …"));

  const meineAuswahl = () => app.meineStimmen.auswahl[key]?.optionen ?? [];

  function zeichnen(): void {
    if (!geladen) return;
    if (!umfrage) {
      setzeTitel("Umfrage nicht gefunden");
      ersetzen(kopf,
        h("h1", null, "Diese Umfrage gibt es nicht (mehr)"),
        h("p", null, "Der Ersteller hat sie gelöscht, oder der Umfragelink ist unvollständig."),
        h("a", { class: "knopf", href: "#meine" }, "Zu meinen Umfragen"));
      ersetzen(abstimmen);
      ersetzen(ergebnis);
      verwaltung.hidden = true;
      return;
    }
    const u = umfrage;
    const jetzt = new Date();
    setzeTitel(u.titel);
    kopfZeichnen(u, jetzt);
    abstimmenZeichnen(u, jetzt);
    ergebnisZeichnen(u);
    if (istErsteller && modus === "normal") verwaltungZeichnen(u, jetzt);
  }

  function kopfZeichnen(u: Umfrage, jetzt: Date): void {
    const a = auswerten(u, stimmenFuer(key, stimmenDocs));
    ersetzen(kopf,
      h("div", { class: "kicker" },
        zustandsMarke(u, jetzt),
        h("span", { class: "marke neutral" }, u.sichtbarkeit === "offen" ? "Offen" : "Verdeckt"),
        h("span", { class: "marke neutral" }, u.auswahlmodus === "einzel" ? "Einzelauswahl" : "Mehrfachauswahl")),
      h("h1", null, u.titel),
      u.beschreibung ? h("p", { class: "beschreibung lead" }, u.beschreibung) : null,
      h("p", { class: "klein" },
        `Erstellt von ${name(ref.erstellerId)} · ${faelligText(u, jetzt)} · `,
        `${a.teilnehmer.length} ${a.teilnehmer.length === 1 ? "Teilnehmer" : "Teilnehmer"}`),
      istErsteller && app.frischAngelegt === key
        ? h("div", { class: "hinweis wichtig" },
          h("b", null, "Umfrage angelegt"),
          h("p", null, "Kopiere jetzt den Umfragelink und poste ihn in Teams."),
          teilenKasten(ref))
        : null);
  }

  function abstimmenZeichnen(u: Umfrage, jetzt: Date): void {
    const laufend = zustand(u, jetzt) === "laufend";
    const gespeichert = meineAuswahl();
    const hatStimme = gespeichert.length > 0;
    const auswahl = entwurf ?? new Set(gespeichert);
    const darf = app.darfSchreiben !== false;
    const kopfzeile = h("h2", { id: "h-abstimmen" }, laufend ? "Abstimmen" : "Deine Stimme");

    const hinweise: HTMLElement[] = [];
    if (u.sichtbarkeit === "verdeckt" && !istErsteller) {
      hinweise.push(h("div", { class: "hinweis" },
        h("p", null, "Deine Wahl ist für andere Teilnehmer nicht sichtbar, der Ersteller sieht sie aber.")));
    }
    if (!darf) {
      hinweise.push(h("div", { class: "hinweis wichtig" },
        h("b", null, "Du kannst diese Umfrage ansehen, aber nicht abstimmen"),
        h("p", null, "Dir fehlt die Freigabe als Contributor. Bitte wende dich an den Betreiber der Umfrageplanung.")));
    }
    if (!laufend) {
      hinweise.push(h("div", { class: "hinweis" },
        h("p", null, "Diese Umfrage ist beendet. Stimmen können nicht mehr abgegeben oder geändert werden.")));
    }

    const typ = u.auswahlmodus === "einzel" ? "radio" : "checkbox";
    const gesperrt = !laufend || !darf || speichert;
    const speichernKnopf = h("button", { type: "submit", class: "knopf primaer" }, hatStimme ? "Stimme ändern" : "Stimme abgeben");
    const zurueckKnopf = hatStimme && laufend && darf
      ? h("button", { type: "button", class: "knopf", disabled: speichert, onclick: () => void zurueckziehen() }, "Stimme zurückziehen")
      : null;
    const knopfZustand = () => {
      const aktuell = entwurf ?? new Set(gespeichert);
      const unveraendert = aktuell.size === gespeichert.length && gespeichert.every((id) => aktuell.has(id));
      speichernKnopf.disabled = gesperrt || aktuell.size === 0 || unveraendert;
    };

    const form = h("form", { class: "stimmzettel", novalidate: true },
      h("fieldset", null,
        h("legend", { class: "klein" }, u.auswahlmodus === "einzel" ? "Wähle eine Option." : "Wähle eine oder mehrere Optionen."),
        u.optionen.map((o) => h("label", { class: "wahl" + (gesperrt ? " gesperrt" : "") },
          h("input", {
            type: typ, name: "stimme", value: o.id, checked: auswahl.has(o.id), disabled: gesperrt,
            onchange: (e: Event) => {
              const el = e.target as HTMLInputElement;
              const neu = new Set(entwurf ?? gespeichert);
              if (typ === "radio") { neu.clear(); neu.add(o.id); }
              else if (el.checked) neu.add(o.id);
              else neu.delete(o.id);
              entwurf = neu;
              knopfZustand();
            },
          }),
          h("span", { class: "text" }, o.text)))),
      laufend && darf ? h("div", { class: "leiste" }, speichernKnopf, zurueckKnopf) : null,
      hatStimme ? h("p", { class: "klein", style: "margin-top:16px" },
        `Gespeichert am ${formatBerlin(app.meineStimmen.auswahl[key]?.geaendertAm ?? "")}.`) : null);
    form.addEventListener("submit", (e) => { e.preventDefault(); void speichern(); });
    knopfZustand();
    // Fokus bei Neuaufbau erhalten
    const fokus = document.activeElement as HTMLInputElement | null;
    const fokusWert = fokus && abstimmen.contains(fokus) ? fokus.value || fokus.textContent : null;
    ersetzen(abstimmen, kopfzeile, hinweise, form);
    if (fokusWert) {
      const ziel = [...abstimmen.querySelectorAll<HTMLElement>("input,button")]
        .find((el) => (el as HTMLInputElement).value === fokusWert || el.textContent === fokusWert);
      ziel?.focus();
    }
  }

  async function speichern(): Promise<void> {
    if (!umfrage || !entwurf || entwurf.size === 0) return;
    const optionen = umfrage.optionen.map((o) => o.id).filter((id) => entwurf?.has(id));
    if (zustand(umfrage, new Date()) !== "laufend") { zeichnen(); return; }
    speichert = true;
    zeichnen();
    try {
      await meineStimmenAendern((d) => stimmeSetzen(d, key, optionen, new Date()));
      entwurf = null;
      ansage("Deine Stimme ist gespeichert.");
    } catch (e) {
      if ((e as DbFehler | undefined)?.code === "invalid_argument") app.darfSchreiben = false;
      ansage(fehlerText(e));
    } finally {
      speichert = false;
      zeichnen();
    }
  }

  async function zurueckziehen(): Promise<void> {
    speichert = true;
    zeichnen();
    try {
      await meineStimmenAendern((d) => stimmeEntfernen(d, key));
      entwurf = null;
      ansage("Deine Stimme ist zurückgezogen.");
    } catch (e) {
      ansage(fehlerText(e));
    } finally {
      speichert = false;
      zeichnen();
    }
  }

  function ergebnisZeichnen(u: Umfrage): void {
    const laufend = zustand(u, new Date()) === "laufend";
    const kopfzeile = h("h2", { id: "h-ergebnis" }, laufend ? "Zwischenergebnis" : "Ergebnis");
    if (!stimmenGeladen) {
      ersetzen(ergebnis, kopfzeile, h("p", { class: "laden" }, "Stimmen werden geladen …"));
      return;
    }
    const a = auswerten(u, stimmenFuer(key, stimmenDocs));
    const sicht = sichtFuer(a, u, ref.erstellerId, app.ich);
    const eigene = new Set(meineAuswahl());
    const max = Math.max(0, ...Object.values(sicht.summen));
    const nenner = Math.max(1, sicht.anzahlTeilnehmer);
    ersetzen(ergebnis, kopfzeile,
      h("p", { class: "klein" },
        sicht.anzahlTeilnehmer === 0 ? "Noch keine Stimmen." :
          `${sicht.anzahlTeilnehmer} ${sicht.anzahlTeilnehmer === 1 ? "Person hat" : "Personen haben"} abgestimmt.`,
        laufend ? " Aktualisiert sich live." : ""),
      h("ul", { class: "ergebnis" }, u.optionen.map((o) => {
        const n = sicht.summen[o.id] ?? 0;
        const anteil = Math.round((n / nenner) * 100);
        const waehler = sicht.waehler?.[o.id] ?? [];
        return h("li", { class: [eigene.has(o.id) ? "eigene" : "", n > 0 && n === max ? "vorn" : ""].join(" ").trim() || null },
          h("div", { class: "zeile" },
            h("span", { class: "text" }, o.text, eigene.has(o.id) ? h("span", { class: "eigene-marke" }, "deine Wahl") : null),
            h("span", { class: "zahl" }, `${n} ${n === 1 ? "Stimme" : "Stimmen"}`)),
          h("div", { class: "balken", role: "img", "aria-label": `${anteil} Prozent der Teilnehmer` },
            h("span", { style: `width:${anteil}%` })),
          sicht.waehler && waehler.length > 0 ? h("div", { class: "namen" }, waehler.map(name).join(", ")) : null);
      })),
      sicht.teilnehmer
        ? (sicht.teilnehmer.length > 0
          ? h("p", { class: "klein", style: "margin-top:16px" }, "Abgestimmt haben: ", sicht.teilnehmer.map(name).join(", "))
          : null)
        : h("p", { class: "klein", style: "margin-top:16px" }, "Verdeckte Umfrage: Namen sieht nur der Ersteller."));
  }

  // -- Verwaltung durch den Ersteller

  function verwaltungZeichnen(u: Umfrage, jetzt: Date): void {
    verwaltung.hidden = false;
    const laufend = zustand(u, jetzt) === "laufend";
    const ausweich = h("div");
    ersetzen(verwaltung,
      h("h2", { id: "h-verwaltung" }, "Verwalten"),
      h("div", { class: "flaeche" },
        h("p", { class: "klein" }, "Nur du als Ersteller siehst diesen Bereich."),
        h("div", { class: "leiste", style: "margin-top:0" },
          h("button", { type: "button", class: "knopf primaer", onclick: () => void linkKopieren(ref, ausweich) }, "Link kopieren"),
          h("button", { type: "button", class: "knopf", onclick: () => modusWechseln("bearbeiten") }, "Bearbeiten"),
          laufend
            ? h("button", { type: "button", class: "knopf", onclick: () => void beenden() }, "Jetzt beenden")
            : h("button", { type: "button", class: "knopf", onclick: () => modusWechseln("oeffnen") }, "Wieder öffnen"),
          h("button", { type: "button", class: "knopf gefahr", onclick: () => modusWechseln("loeschen") }, "Löschen")),
        ausweich));
  }

  function modusWechseln(neu: Modus): void {
    modus = neu;
    if (!umfrage) return;
    if (neu === "normal") { verwaltungZeichnen(umfrage, new Date()); return; }
    if (neu === "bearbeiten") bearbeitenZeichnen(umfrage);
    if (neu === "oeffnen") oeffnenZeichnen();
    if (neu === "loeschen") loeschenZeichnen();
    (verwaltung.querySelector("input, button") as HTMLElement | null)?.focus();
  }

  async function umfrageSpeichern(neu: Umfrage, erfolg: string): Promise<boolean> {
    try {
      await mitWiederholung(() => app.db.doc(umfragePfad(ref)).set({ ...neu, geaendertAm: new Date().toISOString() }));
      ansage(erfolg);
      return true;
    } catch (e) {
      ansage(fehlerText(e));
      return false;
    }
  }

  async function beenden(): Promise<void> {
    if (!umfrage) return;
    await umfrageSpeichern({ ...umfrage, beendetAm: new Date().toISOString() }, "Die Umfrage ist beendet.");
  }

  function hatRoheStimmen(): boolean {
    return stimmenFuer(key, stimmenDocs).length > 0;
  }

  function bearbeitenZeichnen(u: Umfrage): void {
    const gesperrt = hatRoheStimmen();
    const formular = umfrageFormular({
      start: u,
      gesperrt,
      absendenText: "Änderungen speichern",
      async absenden(w) {
        if (!umfrage) return null;
        const jetzt = new Date();
        const datumGeaendert = (w.faelligAm ?? null) !== umfrage.faelligAm;
        const f = pruefeFormular(w, jetzt, datumGeaendert);
        if (hatFehler(f)) return f;
        const neu: Umfrage = {
          ...umfrage,
          titel: w.titel.trim(),
          beschreibung: w.beschreibung.trim(),
          optionen: gesperrt ? umfrage.optionen : w.optionen,
          auswahlmodus: gesperrt ? umfrage.auswahlmodus : w.auswahlmodus,
          sichtbarkeit: w.sichtbarkeit,
          faelligAm: w.faelligAm ?? null,
        };
        // Stand der Stimmen kann sich während des Bearbeitens geändert haben.
        const verstoesse = erlaubteAenderungen(umfrage, neu, hatRoheStimmen());
        if (verstoesse.length > 0) return { optionen: verstoesse.join(" ") };
        if (await umfrageSpeichern(neu, "Änderungen gespeichert.")) modusWechseln("normal");
        return null;
      },
      abbrechen: () => modusWechseln("normal"),
    });
    ersetzen(verwaltung, h("h2", { id: "h-verwaltung" }, "Umfrage bearbeiten"), formular);
  }

  function oeffnenZeichnen(): void {
    const mitDatum = h("input", { type: "checkbox", checked: true });
    const datum = h("input", { type: "date", id: "oeffnen-datum", value: vorschlagDatum(new Date()) });
    const zeit = h("input", { type: "time", id: "oeffnen-zeit", value: "23:59" });
    const datumBox = h("div", { class: "datum" },
      h("div", null, h("label", { for: "oeffnen-datum" }, "Datum"), datum),
      h("div", null, h("label", { for: "oeffnen-zeit" }, "Uhrzeit (deutsche Zeit)"), zeit));
    mitDatum.addEventListener("change", () => { datumBox.hidden = !mitDatum.checked; });
    const fehler = h("p", { class: "fehler", hidden: true, role: "alert" });
    const form = h("form", { novalidate: true },
      h("p", null, "Setze ein neues Fälligkeitsdatum in der Zukunft oder öffne die Umfrage ohne zeitliche Begrenzung."),
      h("label", { class: "wahl" }, mitDatum, h("span", null, "Umfrage endet automatisch")),
      datumBox, fehler,
      h("div", { class: "leiste" },
        h("button", { type: "submit", class: "knopf primaer" }, "Wieder öffnen"),
        h("button", { type: "button", class: "knopf", onclick: () => modusWechseln("normal") }, "Abbrechen")));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!umfrage) return;
      const faellig = mitDatum.checked ? berlinZuUtc(datum.value, zeit.value) : null;
      const problem = faellig === null && mitDatum.checked
        ? "Bitte ein gültiges Datum und eine Uhrzeit eingeben."
        : pruefeWiederOeffnen(faellig, new Date());
      if (problem) { fehler.textContent = problem; fehler.hidden = false; datum.focus(); return; }
      if (await umfrageSpeichern({ ...umfrage, beendetAm: null, faelligAm: faellig }, "Die Umfrage läuft wieder.")) {
        modusWechseln("normal");
      }
    });
    ersetzen(verwaltung, h("h2", { id: "h-verwaltung" }, "Umfrage wieder öffnen"), h("div", { class: "flaeche" }, form));
  }

  function loeschenZeichnen(): void {
    const anzahl = stimmenFuer(key, stimmenDocs).length;
    ersetzen(verwaltung,
      h("h2", { id: "h-verwaltung" }, "Umfrage löschen"),
      h("div", { class: "hinweis wichtig", role: "alertdialog", "aria-labelledby": "h-verwaltung" },
        h("b", null, `„${umfrage?.titel ?? ""}“ samt ${anzahl} ${anzahl === 1 ? "Stimme" : "Stimmen"} endgültig löschen?`),
        h("p", null, "Das lässt sich nicht rückgängig machen. Der Umfragelink funktioniert danach nicht mehr."),
        h("div", { class: "leiste" },
          h("button", { type: "button", class: "knopf primaer", onclick: () => void loeschen() }, "Ja, endgültig löschen"),
          h("button", { type: "button", class: "knopf", onclick: () => modusWechseln("normal") }, "Abbrechen"))));
  }

  async function loeschen(): Promise<void> {
    try {
      await mitWiederholung(() => app.db.doc(umfragePfad(ref)).delete());
      if (app.meineStimmen.auswahl[key]) await meineStimmenAendern((d) => stimmeEntfernen(d, key)).catch(() => undefined);
      ansage("Die Umfrage ist gelöscht.");
      location.hash = "meine";
    } catch (e) {
      ansage(fehlerText(e));
    }
  }

  // -- Abonnements

  const stopp = ladeWaechter(() => {
    if (!geladen) meldung.textContent = "Die Umfrage kann gerade nicht geladen werden. Die Ansicht aktualisiert sich, sobald die Verbindung steht.";
  });

  let endeTimer: ReturnType<typeof setTimeout> | undefined;
  function endeEinplanen(): void {
    clearTimeout(endeTimer);
    const ende = umfrage ? endzeit(umfrage) : null;
    if (!ende) return;
    const rest = ende.getTime() - Date.now();
    if (rest > 0 && rest < 2 ** 31 - 1) endeTimer = setTimeout(() => { entwurf = null; zeichnen(); }, rest + 250);
  }

  const abUmfrage = app.db.doc(umfragePfad(ref)).onSnapshot((snap) => {
    if (snap.metadata.fromCache && !snap.exists) return; // auf Bestätigung warten
    stopp();
    meldung.textContent = "";
    umfrage = snap.exists ? leseUmfrage(snap.data()) : null;
    geladen = true;
    endeEinplanen();
    void namenLaden([ref.erstellerId, app.ich]).then((neu) => { if (neu) zeichnen(); });
    // Verwaiste eigene Stimme zu einer gelöschten Umfrage aufräumen.
    if (!umfrage && !snap.metadata.fromCache && app.meineStimmen.auswahl[key] && app.darfSchreiben !== false) {
      meineStimmenAendern((d) => stimmeEntfernen(d, key)).catch(() => undefined);
    }
    // Bearbeiten-Formular nicht unter den Händen neu aufbauen; Löschen-Dialog bleibt ebenfalls.
    zeichnen();
  }, () => {
    stopp();
    meldung.textContent = "Die Umfrage konnte nicht geladen werden. Bitte die Seite später erneut öffnen.";
  });

  const abStimmen = app.db.collection("stimmen").where("umfragen", "array-contains", key).onSnapshot((snap) => {
    stimmenDocs = snap.docs.map((d) => ({ teilnehmerId: d.id, daten: d.data() }));
    stimmenGeladen = true;
    const a = umfrage ? auswerten(umfrage, stimmenFuer(key, stimmenDocs)) : null;
    if (a) void namenLaden(a.teilnehmer).then((neu) => { if (neu) zeichnen(); });
    zeichnen();
  }, () => {
    ersetzen(ergebnis, h("h2", { id: "h-ergebnis" }, "Zwischenergebnis"),
      h("p", null, "Die Stimmen konnten nicht geladen werden."));
  });

  const beiStimmen = () => zeichnen();
  stimmenBeobachter.add(beiStimmen);
  aufraeumen.push(abUmfrage, abStimmen, stopp, () => clearTimeout(endeTimer), () => stimmenBeobachter.delete(beiStimmen));
}

// ---------------------------------------------------------------------------
// Navigation

function navigieren(): void {
  for (const f of aufraeumen) f();
  aufraeumen = [];
  const anker = location.hash.replace(/^#/, "");
  const ref = linkLesen(anker);
  const aktiv = ref ? "" : anker === "neu" ? "neu" : "meine";
  for (const a of document.querySelectorAll<HTMLAnchorElement>("[data-nav]")) {
    if (a.dataset.nav === aktiv) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (!ref || app.frischAngelegt !== schluessel(ref)) app.frischAngelegt = null;
  if (ref) ansichtUmfrage(ref);
  else if (anker === "neu") ansichtNeu();
  else ansichtMeine();
  window.scrollTo(0, 0);
  inhalt.focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Start

function fehlerseite(titel: string, text: string): void {
  ersetzen(inhalt, h("h1", null, titel), h("p", null, text));
}

async function start(): Promise<void> {
  const p = await ladePlattform();
  if (!p.db || !p.user) {
    fehlerseite("Umfrageplanung nicht verfügbar",
      "Die Umfrageplanung läuft nur als Artefakt in claude.ai und braucht eine Anmeldung in der FISP-Organisation. Bitte öffne den Umfragelink in claude.ai.");
    return;
  }
  const ich = await p.user.id();
  if (!ich) {
    fehlerseite("Bitte anmelden", "Melde dich in claude.ai mit deinem Zugang der FISP-Organisation an und öffne den Umfragelink erneut.");
    return;
  }
  const darf = await p.user.can("data.write").catch(() => null);
  app = {
    db: p.db, user: p.user, ich, darfSchreiben: darf, meineStimmen: leeresStimmenDokument(),
    meineStimmenGeladen: false, frischAngelegt: null,
  };
  if (p.demo) {
    document.querySelector(".rahmen")?.before(h("p", { class: "demo", role: "note" },
      "Demo-Modus: Daten liegen nur in diesem Browser. Andere Person simulieren mit ?als=bernd, Lesezugriff mit ?rolle=viewer."));
  }

  // Eigenes Stimmen-Dokument einmal abonnieren und für alle Ansichten bereithalten.
  app.db.doc(stimmenPfad(ich)).onSnapshot((snap) => {
    if (snap.metadata.hasPendingWrites) return;
    app.meineStimmen = leseStimmenDokument(snap.data());
    app.meineStimmenGeladen = true;
    for (const b of stimmenBeobachter) b();
  }, () => {
    app.meineStimmenGeladen = true;
    for (const b of stimmenBeobachter) b();
  });

  void namenLaden([ich]).then(() => {
    const person = document.getElementById("person");
    if (person) person.textContent = `Angemeldet als ${namen.get(ich) ?? ""}`;
  });

  window.addEventListener("hashchange", navigieren);
  navigieren();
}

void start();
