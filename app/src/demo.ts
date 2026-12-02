// Demo-Ablage für die lokale Entwicklung: bildet `db` und `user` der Artefakt-Laufzeit
// über localStorage nach. Mehrere Tabs mit `?als=bernd` simulieren mehrere Personen.
// Wird im veröffentlichten Artefakt nie verwendet.

import type {
  Abfrage,
  AbfrageSnapshot,
  Benutzer,
  Db,
  DokRef,
  DokSnapshot,
  Plattform,
  SammlungRef,
} from "./plattform.ts";

const SPEICHER = "umfrageplanung-demo";
const NAMEN: Record<string, string> = {
  anna: "Anna Becker",
  bernd: "Bernd Schulz",
  clara: "Clara Wagner",
  dieter: "Dieter Krause",
};

type Daten = Record<string, Record<string, unknown>>;

function lesen(): Daten {
  try {
    return JSON.parse(localStorage.getItem(SPEICHER) ?? "{}") as Daten;
  } catch {
    return {};
  }
}

const beobachter = new Set<() => void>();
function benachrichtigen(): void {
  for (const b of beobachter) b();
}
window.addEventListener("storage", (e) => {
  if (e.key === SPEICHER) benachrichtigen();
});

function schreiben(f: (d: Daten) => void): Promise<void> {
  const d = lesen();
  f(d);
  localStorage.setItem(SPEICHER, JSON.stringify(d));
  queueMicrotask(benachrichtigen);
  return Promise.resolve();
}

const META = { fromCache: false, hasPendingWrites: false };

function snapshot(pfad: string, d: Daten): DokSnapshot {
  const daten = d[pfad];
  return {
    id: pfad.split("/").pop() ?? "",
    exists: daten !== undefined,
    data: () => (daten ? structuredClone(daten) : undefined),
    metadata: META,
  };
}

function dokRef(pfad: string): DokRef {
  return {
    id: pfad.split("/").pop() ?? "",
    path: pfad,
    get: () => Promise.resolve(snapshot(pfad, lesen())),
    set: (data) => schreiben((d) => void (d[pfad] = structuredClone(data))),
    delete: () => schreiben((d) => void delete d[pfad]),
    onSnapshot(next) {
      const f = () => next(snapshot(pfad, lesen()));
      beobachter.add(f);
      setTimeout(f, 30);
      return () => beobachter.delete(f);
    },
  };
}

interface Filter {
  feld: string;
  op: string;
  wert: unknown;
}

function abfrage(pfad: string, filter: Filter[]): Abfrage {
  const ausfuehren = (): AbfrageSnapshot => {
    const d = lesen();
    const tiefe = pfad.split("/").length + 1;
    const docs = Object.keys(d)
      .filter((k) => k.startsWith(pfad + "/") && k.split("/").length === tiefe)
      .sort()
      .filter((k) =>
        filter.every((f) => {
          const v = d[k]?.[f.feld];
          if (f.op === "array-contains") return Array.isArray(v) && v.includes(f.wert);
          if (f.op === "==") return v === f.wert;
          return true;
        }),
      )
      .map((k) => snapshot(k, d));
    return { docs, metadata: META };
  };
  return {
    where: (feld, op, wert) => abfrage(pfad, [...filter, { feld, op, wert }]),
    orderBy: () => abfrage(pfad, filter),
    get: () => Promise.resolve(ausfuehren()),
    onSnapshot(next) {
      const f = () => next(ausfuehren());
      beobachter.add(f);
      setTimeout(f, 30);
      return () => beobachter.delete(f);
    },
  };
}

function sammlung(pfad: string): SammlungRef {
  return { ...abfrage(pfad, []), path: pfad, doc: (id) => dokRef(`${pfad}/${id}`) };
}

export function demoPlattform(): Plattform {
  const ich = new URLSearchParams(location.search).get("als") ?? "anna";
  const rolle = new URLSearchParams(location.search).get("rolle");
  const db: Db = { doc: dokRef, collection: sammlung };
  const user: Benutzer = {
    id: () => Promise.resolve(ich),
    profiles: (ids) =>
      Promise.resolve(Object.fromEntries(ids.map((id) => [id, { name: NAMEN[id] ?? id }]))),
    can: () => Promise.resolve(rolle !== "viewer"),
  };
  return { db, user, demo: true };
}
