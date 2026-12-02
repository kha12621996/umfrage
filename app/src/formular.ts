// Formular zum Anlegen und Bearbeiten einer Umfrage.

import { feldId, h } from "./dom.ts";
import {
  GRENZEN,
  berlinZuUtc,
  neueOptionId,
  utcZuBerlin,
  vorschlagDatum,
  type Auswahlmodus,
  type Fehler,
  type Option,
  type Sichtbarkeit,
  type Umfrage,
} from "./logik.ts";

export interface FormularWerte {
  titel: string;
  beschreibung: string;
  optionen: Option[];
  auswahlmodus: Auswahlmodus;
  sichtbarkeit: Sichtbarkeit;
  /** ISO-Zeitpunkt, null = ohne Fälligkeitsdatum, undefined = ungültige Eingabe. */
  faelligAm: string | null | undefined;
}

export interface FormularEinstellungen {
  start?: Umfrage;
  /** Gesperrte Struktur: Optionen fest, Sichtbarkeit nur noch verdeckter. Der Auswahlmodus bleibt änderbar. */
  gesperrt: boolean;
  absendenText: string;
  /** Liefert Fehler zurück oder null bei Erfolg. */
  absenden(werte: FormularWerte): Promise<Fehler | null>;
  abbrechen?: () => void;
}

export function umfrageFormular(e: FormularEinstellungen): HTMLFormElement {
  const start = e.start;
  const ids = {
    titel: feldId("titel"),
    beschreibung: feldId("beschreibung"),
    optionen: feldId("optionen"),
    faellig: feldId("faellig"),
    modus: feldId("modus"),
    sicht: feldId("sicht"),
  };
  const fehlerEl: Record<keyof Fehler, HTMLElement> = {
    titel: h("p", { class: "fehler", id: ids.titel + "-f", hidden: true }),
    beschreibung: h("p", { class: "fehler", id: ids.beschreibung + "-f", hidden: true }),
    optionen: h("p", { class: "fehler", id: ids.optionen + "-f", hidden: true }),
    auswahlmodus: h("p", { class: "fehler", id: ids.modus + "-f", hidden: true }),
    sichtbarkeit: h("p", { class: "fehler", id: ids.sicht + "-f", hidden: true }),
    faelligAm: h("p", { class: "fehler", id: ids.faellig + "-f", hidden: true }),
  };

  // Titel und Beschreibung
  const titel = h("input", {
    type: "text", id: ids.titel, name: "titel", maxlength: GRENZEN.titel, required: true,
    autocomplete: "off", "aria-describedby": ids.titel + "-f",
  });
  titel.value = start?.titel ?? "";
  const beschreibung = h("textarea", {
    id: ids.beschreibung, name: "beschreibung", maxlength: GRENZEN.beschreibung,
    "aria-describedby": ids.beschreibung + "-h " + ids.beschreibung + "-f",
  });
  beschreibung.value = start?.beschreibung ?? "";

  // Optionen
  let optionen: Option[] = start ? start.optionen.map((o) => ({ ...o })) : [
    { id: "o1", text: "" },
    { id: "o2", text: "" },
  ];
  const optionsliste = h("ol", { class: "optionsliste", id: ids.optionen });

  function optionenZeichnen(fokusIndex?: number): void {
    optionsliste.replaceChildren();
    optionen.forEach((o, i) => {
      const eingabe = h("input", {
        type: "text", value: o.text, maxlength: GRENZEN.optionText, autocomplete: "off",
        "aria-label": `Option ${i + 1}`, disabled: e.gesperrt, "aria-describedby": ids.optionen + "-f",
        oninput: (ev: Event) => { o.text = (ev.target as HTMLInputElement).value; },
        onkeydown: (ev: Event) => {
          const k = ev as KeyboardEvent;
          if (k.key === "Enter") {
            k.preventDefault();
            if (i === optionen.length - 1 && optionen.length < GRENZEN.optionenMax) hinzufuegen();
            else (optionsliste.querySelectorAll("input")[i + 1] as HTMLInputElement | undefined)?.focus();
          }
        },
      });
      const aktionen = e.gesperrt ? h("span") : h("span", { class: "aktionen" },
        h("button", {
          type: "button", class: "knopf symbol", "aria-label": `Option ${i + 1} nach oben`, disabled: i === 0,
          onclick: () => { verschieben(i, -1); },
        }, "↑"),
        h("button", {
          type: "button", class: "knopf symbol", "aria-label": `Option ${i + 1} nach unten`, disabled: i === optionen.length - 1,
          onclick: () => { verschieben(i, 1); },
        }, "↓"),
        h("button", {
          type: "button", class: "knopf symbol", "aria-label": `Option ${i + 1} entfernen`, disabled: optionen.length <= GRENZEN.optionenMin,
          onclick: () => { optionen.splice(i, 1); optionenZeichnen(Math.min(i, optionen.length - 1)); },
        }, "×"),
      );
      optionsliste.append(h("li", null, h("span", { class: "nr", "aria-hidden": "true" }, `${i + 1}.`), eingabe, aktionen));
    });
    hinzuKnopf.disabled = e.gesperrt || optionen.length >= GRENZEN.optionenMax;
    if (fokusIndex !== undefined) (optionsliste.querySelectorAll("input")[fokusIndex] as HTMLInputElement | undefined)?.focus();
  }
  function verschieben(i: number, richtung: number): void {
    const j = i + richtung;
    const a = optionen[i];
    const b = optionen[j];
    if (!a || !b) return;
    optionen[i] = b;
    optionen[j] = a;
    optionenZeichnen();
    (optionsliste.querySelectorAll("li")[j]?.querySelector(`[aria-label^="Option ${j + 1} nach ${richtung < 0 ? "oben" : "unten"}"]`) as HTMLButtonElement | null)?.focus();
  }
  function hinzufuegen(): void {
    optionen.push({ id: neueOptionId(optionen.map((o) => o.id)), text: "" });
    optionenZeichnen(optionen.length - 1);
  }
  const hinzuKnopf = h("button", { type: "button", class: "knopf klein", onclick: hinzufuegen }, "+ Option hinzufügen");
  optionenZeichnen();

  // Auswahlmodus und Sichtbarkeit
  const name = feldId("f");
  const modus = (wert: Auswahlmodus, text: string, hilfe: string) =>
    h("label", { class: "wahl" },
      h("input", {
        type: "radio", name: name + "-modus", value: wert, "aria-describedby": ids.modus + "-f",
        checked: (start?.auswahlmodus ?? "einzel") === wert,
      }),
      h("span", null, text, h("small", null, hilfe)));
  const nurVerdeckt = e.gesperrt && start?.sichtbarkeit === "verdeckt";
  const sicht = (wert: Sichtbarkeit, text: string, hilfe: string) =>
    h("label", { class: "wahl" + (nurVerdeckt && wert === "offen" ? " gesperrt" : "") },
      h("input", {
        type: "radio", name: name + "-sicht", value: wert, disabled: nurVerdeckt && wert === "offen",
        "aria-describedby": ids.sicht + "-f",
        checked: (start?.sichtbarkeit ?? "offen") === wert,
      }),
      h("span", null, text, h("small", null, hilfe)));

  // Fälligkeitsdatum
  const startFaellig = start?.faelligAm ? utcZuBerlin(start.faelligAm) : null;
  const mitDatum = h("input", { type: "checkbox", checked: startFaellig !== null });
  const datum = h("input", {
    type: "date", id: ids.faellig, value: startFaellig?.datum ?? vorschlagDatum(new Date()),
    "aria-describedby": ids.faellig + "-f",
  });
  const zeit = h("input", {
    type: "time", id: ids.faellig + "-zeit", value: startFaellig?.zeit ?? "23:59",
    "aria-describedby": ids.faellig + "-f",
  });
  const datumBox = h("div", { class: "datum", hidden: startFaellig === null },
    h("div", null, h("label", { for: ids.faellig }, "Datum"), datum),
    h("div", null, h("label", { for: ids.faellig + "-zeit" }, "Uhrzeit (deutsche Zeit)"), zeit));
  mitDatum.addEventListener("change", () => {
    datumBox.hidden = !mitDatum.checked;
    if (mitDatum.checked) datum.focus();
  });

  const absendenKnopf = h("button", { type: "submit", class: "knopf primaer" }, e.absendenText);
  const formular = h("form", { novalidate: true, class: "umfrageformular" },
    h("div", { class: "feld" },
      h("label", { for: ids.titel }, "Titel"),
      titel, fehlerEl.titel),
    h("div", { class: "feld" },
      h("label", { for: ids.beschreibung }, "Beschreibung (optional)"),
      h("span", { class: "hilfe", id: ids.beschreibung + "-h" }, "Zum Beispiel Ort, Anlass oder was mit der Auswahl passiert."),
      beschreibung, fehlerEl.beschreibung),
    h("fieldset", { class: "feld" },
      h("legend", null, "Optionen"),
      h("span", { class: "hilfe" }, e.gesperrt
        ? "Es gibt bereits Stimmen. Die Optionen sind deshalb fest."
        : `Mindestens ${GRENZEN.optionenMin}, in der Reihenfolge, in der sie angezeigt werden.`),
      optionsliste,
      e.gesperrt ? null : hinzuKnopf,
      fehlerEl.optionen),
    h("fieldset", { class: "feld" },
      h("legend", null, "Auswahlmodus"),
      modus("einzel", "Einzelauswahl", "Jeder Teilnehmer wählt genau eine Option."),
      modus("mehrfach", "Mehrfachauswahl", "Jeder Teilnehmer wählt beliebig viele Optionen."),
      e.gesperrt ? h("span", { class: "hilfe" },
        "Der Auswahlmodus bleibt änderbar. Zur Einzelauswahl wechseln geht nur, solange niemand mehrere Optionen gewählt hat.") : null,
      fehlerEl.auswahlmodus),
    h("fieldset", { class: "feld" },
      h("legend", null, "Sichtbarkeit"),
      nurVerdeckt ? h("span", { class: "hilfe" }, "Nach der ersten Stimme kann eine verdeckte Umfrage nicht mehr offen werden.") : null,
      sicht("offen", "Offen", "Alle sehen das Zwischenergebnis und wer welche Option gewählt hat."),
      sicht("verdeckt", "Verdeckt", "Teilnehmer sehen nur die Summen. Du als Ersteller siehst alles."),
      fehlerEl.sichtbarkeit),
    h("fieldset", { class: "feld" },
      h("legend", null, "Fälligkeitsdatum"),
      h("label", { class: "wahl" }, mitDatum, h("span", null, "Umfrage endet automatisch",
        h("small", null, "Ohne Fälligkeitsdatum läuft die Umfrage, bis du sie beendest."))),
      datumBox, fehlerEl.faelligAm),
    h("div", { class: "leiste" },
      absendenKnopf,
      e.abbrechen ? h("button", { type: "button", class: "knopf", onclick: () => e.abbrechen?.() }, "Abbrechen") : null),
  );

  function werte(): FormularWerte {
    const gewaehlt = (n: string) => (formular.querySelector(`input[name="${n}"]:checked`) as HTMLInputElement | null)?.value;
    return {
      titel: titel.value,
      beschreibung: beschreibung.value,
      optionen: optionen.map((o) => ({ id: o.id, text: o.text.trim() })).filter((o) => o.text.length > 0),
      auswahlmodus: (gewaehlt(name + "-modus") as Auswahlmodus | undefined) ?? "einzel",
      sichtbarkeit: (gewaehlt(name + "-sicht") as Sichtbarkeit | undefined) ?? "offen",
      faelligAm: mitDatum.checked ? berlinZuUtc(datum.value, zeit.value) ?? undefined : null,
    };
  }

  function fehlerZeigen(f: Fehler): void {
    const felder: [keyof Fehler, HTMLElement][] = [
      ["titel", titel], ["beschreibung", beschreibung],
      ["optionen", optionsliste.querySelector("input") ?? optionsliste],
      ["auswahlmodus", formular.querySelector<HTMLElement>(`input[name="${name}-modus"]:checked`) ?? formular],
      ["sichtbarkeit", formular.querySelector<HTMLElement>(`input[name="${name}-sicht"]:checked`) ?? formular],
      ["faelligAm", datum],
    ];
    let erstes: HTMLElement | null = null;
    for (const [feld, eingabe] of felder) {
      const text = f[feld];
      fehlerEl[feld].textContent = text ?? "";
      fehlerEl[feld].hidden = !text;
      if (feld === "optionen") {
        for (const i of optionsliste.querySelectorAll("input")) {
          if (text) i.setAttribute("aria-invalid", "true");
          else i.removeAttribute("aria-invalid");
        }
      } else if (text) eingabe.setAttribute("aria-invalid", "true");
      else eingabe.removeAttribute("aria-invalid");
      if (text && !erstes) erstes = eingabe;
    }
    erstes?.focus();
  }

  formular.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    absendenKnopf.disabled = true;
    try {
      const f = await e.absenden(werte());
      if (f) fehlerZeigen(f);
    } finally {
      absendenKnopf.disabled = false;
    }
  });
  return formular;
}
