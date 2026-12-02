# Umfrageplanung

Interne Umfragen für die Eventplanung der FISP: Umfrage anlegen, Umfragelink in Teams teilen, abstimmen, Zwischenergebnis live sehen. Läuft als Claude-Artefakt; Login und Speicherung stellt die Plattform (`user`, `db`). Fachbegriffe: `CONTEXT.md`, Konzept: `docs/konzept/index.html`, Entscheidungen: `docs/adr/`.

Veröffentlicht: https://claude.ai/artifact/EzSgNeYb9TbuA6ST3xoeft

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `app/src/logik.ts` | Reine Fachlogik: Zustand, Validierung, gesperrte Struktur, Auswertung, Sichtbarkeit, Umfragelink, Zeit (Europe/Berlin) |
| `app/src/logik.test.ts` | Unit-Tests (`node --test`) |
| `app/src/main.ts` | Oberfläche: Meine Umfragen, Neue Umfrage, Umfrage mit Abstimmen, Ergebnis und Verwaltung |
| `app/src/formular.ts` | Formular für Anlegen und Bearbeiten |
| `app/src/plattform.ts` | Schnittstelle zu `db` und `user` |
| `app/src/demo.ts` | Lokale Demo-Ablage (localStorage), nur auf localhost aktiv |
| `app/src/konfig.ts` | Öffentliche Adresse des Artefakts für den Umfragelink |
| `app/index.html`, `app/styles.css` | Seitenvorlage und FI-SP-Design (Tokens aus dem FI-SP Design System) |
| `scripts/build.mjs` | Baut alles zu einer Datei `dist/index.html` |

## Entwickeln

```bash
npm install
npm run check      # Typprüfung, Tests, Build
python3 -m http.server 8765 -d dist
```

Lokal unter `http://localhost:8765/` läuft die Demo-Ablage. `?als=bernd` simuliert eine andere Person, `?rolle=viewer` eine Person ohne Schreibrecht. `?beispiel=1` legt eine Beispielumfrage „Sommerfest 2027“ an, in der Anna angelegt hat und zehn Testnutzer abgestimmt haben.

## Veröffentlichen

1. `npm run check`
2. `dist/index.html` als neue Version des Artefakts veröffentlichen.
3. Deklaration (einmalig gesetzt, bei Änderungen neu deklarieren):

```json
{
  "db": { "rules": [
    { "path": "umfragen",        "read": "view", "write": "owner" },
    { "path": "umfragen/{self}", "read": "view", "write": "interact" },
    { "path": "stimmen",         "read": "view", "write": "owner" },
    { "path": "stimmen/{self}",  "read": "view", "write": "interact" }
  ] },
  "user": { "scopes": ["profile"] }
}
```

4. Freigabe in claude.ai für die FISP-Organisation mit der Stufe **Contributor**.
