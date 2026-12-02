import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  auswerten,
  berlinZuUtc,
  bereinigeOptionen,
  endzeit,
  erlaubteAenderungen,
  formatBerlin,
  gueltigeStimme,
  hatFehler,
  leseStimmenDokument,
  leeresStimmenDokument,
  linkKodieren,
  linkLesen,
  neueOptionId,
  neueUmfrageId,
  pruefeWiederOeffnen,
  schluessel,
  schluesselLesen,
  sichtFuer,
  stimmeEntfernen,
  stimmenFuer,
  stimmeSetzen,
  utcZuBerlin,
  validiereUmfrage,
  zustand,
  type Umfrage,
} from "./logik.ts";

const JETZT = new Date("2026-12-02T12:00:00Z");

function umfrage(teil: Partial<Umfrage> = {}): Umfrage {
  return {
    titel: "Weihnachtsfeier",
    beschreibung: "",
    optionen: [
      { id: "o1", text: "Donnerstag" },
      { id: "o2", text: "Freitag" },
      { id: "o3", text: "Samstag" },
    ],
    auswahlmodus: "einzel",
    sichtbarkeit: "offen",
    faelligAm: null,
    beendetAm: null,
    erstelltAm: "2026-12-01T08:00:00Z",
    geaendertAm: "2026-12-01T08:00:00Z",
    ...teil,
  };
}

describe("zustand und endzeit", () => {
  test("ohne Fälligkeitsdatum läuft die Umfrage", () => {
    assert.equal(zustand(umfrage(), JETZT), "laufend");
    assert.equal(endzeit(umfrage()), null);
  });
  test("Fälligkeitsdatum in der Zukunft: laufend", () => {
    assert.equal(zustand(umfrage({ faelligAm: "2026-12-02T12:00:01Z" }), JETZT), "laufend");
  });
  test("Fälligkeitsdatum erreicht: beendet", () => {
    assert.equal(zustand(umfrage({ faelligAm: "2026-12-02T12:00:00Z" }), JETZT), "beendet");
  });
  test("manuell beendet: beendet, auch mit Datum in der Zukunft", () => {
    const u = umfrage({ faelligAm: "2027-01-01T00:00:00Z", beendetAm: "2026-12-02T10:00:00Z" });
    assert.equal(zustand(u, JETZT), "beendet");
    assert.equal(endzeit(u)?.toISOString(), "2026-12-02T10:00:00.000Z");
  });
});

describe("validiereUmfrage", () => {
  const gut = { titel: "Feier", beschreibung: "", optionen: ["A", "B"], faelligAm: null };
  test("gültiger Entwurf hat keine Fehler", () => {
    assert.equal(hatFehler(validiereUmfrage(gut, JETZT)), false);
  });
  test("Titel ist Pflicht und höchstens 120 Zeichen", () => {
    assert.ok(validiereUmfrage({ ...gut, titel: "   " }, JETZT).titel);
    assert.ok(validiereUmfrage({ ...gut, titel: "x".repeat(121) }, JETZT).titel);
    assert.equal(validiereUmfrage({ ...gut, titel: "x".repeat(120) }, JETZT).titel, undefined);
  });
  test("Beschreibung höchstens 1.000 Zeichen", () => {
    assert.ok(validiereUmfrage({ ...gut, beschreibung: "x".repeat(1001) }, JETZT).beschreibung);
  });
  test("mindestens zwei, höchstens 50 Optionen", () => {
    assert.ok(validiereUmfrage({ ...gut, optionen: ["A"] }, JETZT).optionen);
    const viele = Array.from({ length: 51 }, (_, i) => `O${i}`);
    assert.ok(validiereUmfrage({ ...gut, optionen: viele }, JETZT).optionen);
  });
  test("Duplikate ohne Groß-/Kleinschreibung und Randleerzeichen", () => {
    const f = validiereUmfrage({ ...gut, optionen: ["Freitag", " freitag "] }, JETZT);
    assert.match(f.optionen ?? "", /doppelt/);
  });
  test("Option höchstens 120 Zeichen", () => {
    assert.ok(validiereUmfrage({ ...gut, optionen: ["A", "x".repeat(121)] }, JETZT).optionen);
  });
  test("Fälligkeitsdatum muss in der Zukunft liegen", () => {
    assert.ok(validiereUmfrage({ ...gut, faelligAm: "2026-12-01T00:00:00Z" }, JETZT).faelligAm);
    assert.equal(validiereUmfrage({ ...gut, faelligAm: "2026-12-03T00:00:00Z" }, JETZT).faelligAm, undefined);
  });
  test("bereinigeOptionen entfernt leere Zeilen und Randleerzeichen", () => {
    assert.deepEqual(bereinigeOptionen([" A ", "", "  ", "B"]), ["A", "B"]);
  });
});

describe("erlaubteAenderungen", () => {
  const alt = umfrage();
  const einzelStimme = [{ optionen: ["o1"] }];
  test("ohne Stimmen ist alles erlaubt", () => {
    const neu = umfrage({ auswahlmodus: "mehrfach", sichtbarkeit: "verdeckt", optionen: [{ id: "o1", text: "X" }, { id: "o9", text: "Y" }] });
    assert.deepEqual(erlaubteAenderungen(alt, neu, []), {});
  });
  test("mit Stimmen: Optionen gesperrt", () => {
    const umbenannt = umfrage({ optionen: [{ id: "o1", text: "Do" }, ...alt.optionen.slice(1)] });
    assert.ok(erlaubteAenderungen(alt, umbenannt, einzelStimme).optionen);
  });
  test("mit Stimmen: einzel → mehrfach erlaubt", () => {
    assert.deepEqual(erlaubteAenderungen(alt, umfrage({ auswahlmodus: "mehrfach" }), einzelStimme), {});
  });
  test("mit Stimmen: mehrfach → einzel erlaubt, solange jede Stimme nur eine Option hat", () => {
    const mehrfach = umfrage({ auswahlmodus: "mehrfach" });
    assert.deepEqual(erlaubteAenderungen(mehrfach, umfrage(), [{ optionen: ["o1"] }, { optionen: ["o2"] }]), {});
  });
  test("mit Stimmen: mehrfach → einzel verboten, wenn eine Stimme mehrere Optionen hat", () => {
    const mehrfach = umfrage({ auswahlmodus: "mehrfach" });
    const f = erlaubteAenderungen(mehrfach, umfrage(), [{ optionen: ["o1", "o2"] }, { optionen: ["o3"] }]);
    assert.match(f.auswahlmodus ?? "", /Eine Person/);
  });
  test("mit Stimmen: offen → verdeckt erlaubt, verdeckt → offen nicht", () => {
    assert.deepEqual(erlaubteAenderungen(alt, umfrage({ sichtbarkeit: "verdeckt" }), einzelStimme), {});
    const verdeckt = umfrage({ sichtbarkeit: "verdeckt" });
    assert.ok(erlaubteAenderungen(verdeckt, umfrage({ sichtbarkeit: "offen" }), einzelStimme).sichtbarkeit);
  });
  test("Titel und Fälligkeitsdatum bleiben änderbar", () => {
    assert.deepEqual(erlaubteAenderungen(alt, umfrage({ titel: "Neu", faelligAm: "2027-01-01T00:00:00Z" }), einzelStimme), {});
  });
});

describe("pruefeWiederOeffnen", () => {
  test("ohne Datum oder mit Datum in der Zukunft erlaubt", () => {
    assert.equal(pruefeWiederOeffnen(null, JETZT), null);
    assert.equal(pruefeWiederOeffnen("2026-12-03T00:00:00Z", JETZT), null);
  });
  test("Datum in der Vergangenheit verboten", () => {
    assert.ok(pruefeWiederOeffnen("2026-12-01T00:00:00Z", JETZT));
  });
});

describe("gueltigeStimme und auswerten", () => {
  const vorher = "2026-12-02T09:00:00Z";
  test("Einzelauswahl verlangt genau eine Option", () => {
    assert.equal(gueltigeStimme(umfrage(), { optionen: ["o1"], geaendertAm: vorher }), true);
    assert.equal(gueltigeStimme(umfrage(), { optionen: ["o1", "o2"], geaendertAm: vorher }), false);
    assert.equal(gueltigeStimme(umfrage(), { optionen: [], geaendertAm: vorher }), false);
  });
  test("Mehrfachauswahl ohne Obergrenze, aber ohne Doppelungen", () => {
    const u = umfrage({ auswahlmodus: "mehrfach" });
    assert.equal(gueltigeStimme(u, { optionen: ["o1", "o2", "o3"], geaendertAm: vorher }), true);
    assert.equal(gueltigeStimme(u, { optionen: ["o1", "o1"], geaendertAm: vorher }), false);
  });
  test("unbekannte Optionen sind ungültig", () => {
    assert.equal(gueltigeStimme(umfrage(), { optionen: ["o7"], geaendertAm: vorher }), false);
  });
  test("nach dem Ende geänderte Stimmen sind ungültig", () => {
    const u = umfrage({ beendetAm: "2026-12-02T10:00:00Z" });
    assert.equal(gueltigeStimme(u, { optionen: ["o1"], geaendertAm: vorher }), true);
    assert.equal(gueltigeStimme(u, { optionen: ["o1"], geaendertAm: "2026-12-02T10:00:01Z" }), false);
  });
  test("auswerten zählt nur gültige Stimmen, eine pro Person", () => {
    const a = auswerten(umfrage(), [
      { teilnehmerId: "anna", optionen: ["o1"], geaendertAm: vorher },
      { teilnehmerId: "bernd", optionen: ["o1"], geaendertAm: vorher },
      { teilnehmerId: "clara", optionen: ["o2"], geaendertAm: vorher },
      { teilnehmerId: "clara", optionen: ["o3"], geaendertAm: vorher },
      { teilnehmerId: "dieter", optionen: ["o1", "o2"], geaendertAm: vorher },
    ]);
    assert.deepEqual(a.summen, { o1: 2, o2: 1, o3: 0 });
    assert.deepEqual(a.waehler.o1, ["anna", "bernd"]);
    assert.deepEqual(a.teilnehmer, ["anna", "bernd", "clara"]);
  });
});

describe("sichtFuer", () => {
  const a = { summen: { o1: 1 }, waehler: { o1: ["bernd"] }, teilnehmer: ["bernd"] };
  test("offen: alle sehen Namen", () => {
    const s = sichtFuer(a, { sichtbarkeit: "offen" }, "anna", "clara");
    assert.deepEqual(s.waehler, { o1: ["bernd"] });
    assert.equal(s.hinweisVerdeckt, false);
  });
  test("verdeckt: Teilnehmer sehen nur Summen und den Hinweis", () => {
    const s = sichtFuer(a, { sichtbarkeit: "verdeckt" }, "anna", "clara");
    assert.equal(s.waehler, null);
    assert.equal(s.teilnehmer, null);
    assert.deepEqual(s.summen, { o1: 1 });
    assert.equal(s.anzahlTeilnehmer, 1);
    assert.equal(s.hinweisVerdeckt, true);
  });
  test("verdeckt: der Ersteller sieht alles, ohne Hinweis", () => {
    const s = sichtFuer(a, { sichtbarkeit: "verdeckt" }, "anna", "anna");
    assert.deepEqual(s.teilnehmer, ["bernd"]);
    assert.equal(s.hinweisVerdeckt, false);
  });
});

describe("Stimmen-Dokument", () => {
  test("setzen, ändern, zurückziehen hält umfragen und auswahl synchron", () => {
    let d = leeresStimmenDokument();
    d = stimmeSetzen(d, "anna~abc", ["o2"], JETZT);
    d = stimmeSetzen(d, "anna~abc", ["o1"], JETZT);
    d = stimmeSetzen(d, "bernd~xyz", ["o3"], JETZT);
    assert.deepEqual(d.umfragen, ["anna~abc", "bernd~xyz"]);
    assert.deepEqual(d.auswahl["anna~abc"]?.optionen, ["o1"]);
    d = stimmeEntfernen(d, "anna~abc");
    assert.deepEqual(d.umfragen, ["bernd~xyz"]);
    assert.equal(d.auswahl["anna~abc"], undefined);
  });
  test("leseStimmenDokument verträgt fehlerhafte Daten", () => {
    assert.deepEqual(leseStimmenDokument(undefined), leeresStimmenDokument());
    const d = leseStimmenDokument({ umfragen: ["x"], auswahl: { a: { optionen: ["o1", 3], geaendertAm: "t" }, b: "kaputt" } });
    assert.deepEqual(d, { umfragen: ["a"], auswahl: { a: { optionen: ["o1"], geaendertAm: "t" } } });
  });
  test("stimmenFuer löst die Stimmen einer Umfrage heraus", () => {
    const s = stimmenFuer("anna~abc", [
      { teilnehmerId: "bernd", daten: { auswahl: { "anna~abc": { optionen: ["o1"], geaendertAm: "t" } } } },
      { teilnehmerId: "clara", daten: { auswahl: {} } },
    ]);
    assert.deepEqual(s, [{ teilnehmerId: "bernd", optionen: ["o1"], geaendertAm: "t" }]);
  });
});

describe("Umfragelink", () => {
  test("Hin- und Rückweg", () => {
    const ref = { erstellerId: "user_01AbC:äö", umfrageId: "k7p2xq9a1m" };
    const anker = linkKodieren(ref);
    assert.match(anker, /^u-[0-9a-f]+-k7p2xq9a1m$/);
    assert.deepEqual(linkLesen(anker), ref);
    assert.deepEqual(linkLesen("#" + anker), ref);
  });
  test("ungültige Anker", () => {
    assert.equal(linkLesen("#meine"), null);
    assert.equal(linkLesen("u-zz-k7p2xq9a1m"), null);
    assert.equal(linkLesen("u-616-k7p2xq9a1m"), null);
    assert.equal(linkLesen("u-61-kurz"), null);
  });
  test("schluessel und schluesselLesen", () => {
    const ref = { erstellerId: "a~b", umfrageId: "k7p2xq9a1m" };
    assert.deepEqual(schluesselLesen(schluessel(ref)), ref);
    assert.equal(schluesselLesen("ohne"), null);
  });
  test("neueUmfrageId: 10 Zeichen a–z0–9", () => {
    for (let i = 0; i < 50; i++) assert.match(neueUmfrageId(), /^[a-z0-9]{10}$/);
  });
  test("neueOptionId vermeidet belegte IDs", () => {
    assert.equal(neueOptionId(["o1", "o2", "o4"]), "o3");
  });
});

describe("Zeit in Europe/Berlin", () => {
  test("Winterzeit: UTC+1", () => {
    assert.equal(berlinZuUtc("2026-12-24", "23:59"), "2026-12-24T22:59:00.000Z");
  });
  test("Sommerzeit: UTC+2", () => {
    assert.equal(berlinZuUtc("2026-07-01", "12:00"), "2026-07-01T10:00:00.000Z");
  });
  test("Rückweg für Eingabefelder", () => {
    assert.deepEqual(utcZuBerlin("2026-12-24T22:59:00.000Z"), { datum: "2026-12-24", zeit: "23:59" });
    assert.deepEqual(utcZuBerlin("2026-07-01T10:00:00.000Z"), { datum: "2026-07-01", zeit: "12:00" });
  });
  test("ungültige Eingaben", () => {
    assert.equal(berlinZuUtc("2026-02-31", "12:00"), null);
    assert.equal(berlinZuUtc("", "12:00"), null);
    assert.equal(berlinZuUtc("2026-02-01", "25:00"), null);
  });
  test("Anzeige", () => {
    assert.equal(formatBerlin("2026-12-24T22:59:00.000Z"), "24.12.2026, 23:59 Uhr");
  });
});
