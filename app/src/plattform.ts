// Schmale Schnittstelle zu den Plattformfähigkeiten `db` und `user` der Artefakt-Laufzeit.
// Nur die Teile, die die Umfrageplanung nutzt.

import { demoPlattform } from "./demo.ts";

export interface DokSnapshot {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}

export interface AbfrageSnapshot {
  docs: DokSnapshot[];
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}

export interface DbFehler {
  code: string;
  message: string;
}

export type Abmelden = () => void;

export interface DokRef {
  id: string;
  path: string;
  get(): Promise<DokSnapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
  onSnapshot(next: (s: DokSnapshot) => void, error?: (e: DbFehler) => void): Abmelden;
}

export interface Abfrage {
  where(feld: string, op: string, wert: unknown): Abfrage;
  orderBy(feld: string, richtung?: "asc" | "desc"): Abfrage;
  get(): Promise<AbfrageSnapshot>;
  onSnapshot(next: (s: AbfrageSnapshot) => void, error?: (e: DbFehler) => void): Abmelden;
}

export interface SammlungRef extends Abfrage {
  path: string;
  doc(id: string): DokRef;
}

export interface Db {
  doc(pfad: string): DokRef;
  collection(pfad: string): SammlungRef;
}

export interface Profil {
  name: string;
}

export interface Benutzer {
  id(): Promise<string | null>;
  profiles(ids: string[]): Promise<Record<string, Profil | undefined>>;
  can(name: string): Promise<boolean | null>;
}

export interface Plattform {
  db: Db | null;
  user: Benutzer | null;
  demo: boolean;
}

interface ClaudeLaufzeit {
  use(name: string): Promise<unknown>;
}

declare global {
  interface Window {
    claude?: ClaudeLaufzeit;
  }
}

/** Lokale Entwicklung: Seite direkt aus Datei oder von localhost geöffnet. */
export function istLokal(): boolean {
  return location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname);
}

/** Fähigkeiten laden. Lokal ohne Artefakt-Laufzeit wird die Demo-Ablage genutzt. */
export async function ladePlattform(): Promise<Plattform> {
  const laufzeit = window.claude;
  if (!laufzeit) {
    if (istLokal()) return demoPlattform();
    return { db: null, user: null, demo: false };
  }
  const [db, user] = await Promise.all([
    laufzeit.use("db").catch(() => null),
    laufzeit.use("user").catch(() => null),
  ]);
  return { db: (db as Db | null) ?? null, user: (user as Benutzer | null) ?? null, demo: false };
}
