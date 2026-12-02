# Umfrageplanung

Webanwendung, mit der Mitarbeitende der FISP Umfragen zur Planung interner Events anlegen, per Link teilen und gemeinsam auswerten.

## Sprache

### Umfrage und Beteiligte

**Umfrage**:
Eine Frage mit Titel, optionaler Beschreibung und einer festen Liste von mindestens zwei Optionen, über die Teilnehmer abstimmen.
_Vermeiden_: Abstimmung, Poll, Event-Check

**Ersteller**:
Die eine Person, die eine Umfrage angelegt hat und sie allein verwaltet; jeder Teilnehmer kann Ersteller eigener Umfragen werden, und der Ersteller kann in seiner Umfrage selbst abstimmen.
_Vermeiden_: Admin, Besitzer, Organisator

**Teilnehmer**:
Eine Person aus der FISP-Organisation, die über den Umfragelink an einer Umfrage teilnimmt; sie wird über ihre Anmeldung erkannt, nicht über einen eingegebenen Namen.
_Vermeiden_: Nutzer, Kollege, Wähler

**Umfragelink**:
Der generierte Link, über den eine Umfrage geteilt wird (z. B. in Microsoft Teams) und den jeder Teilnehmer zum Abstimmen öffnet. Er ist der einzige Weg zu einer fremden Umfrage; eine Liste aller Umfragen gibt es nicht.
_Vermeiden_: Einladung, URL

**Meine Umfragen**:
Die Umfragen, die eine Person erstellt oder an denen sie mit einer Stimme teilgenommen hat.
_Vermeiden_: Dashboard, Übersicht, alle Umfragen

### Optionen und Stimmen

**Option**:
Eine der vom Ersteller vorgegebenen Antwortmöglichkeiten einer Umfrage; zunächst immer ein Freitext, eindeutig innerhalb der Umfrage. Teilnehmer können keine Optionen ergänzen.
_Vermeiden_: Antwort, Auswahl, Choice

**Stimme**:
Die aktuelle Auswahl eines Teilnehmers in einer Umfrage: eine oder mehrere Optionen, je nach Auswahlmodus. Ein Teilnehmer hat pro Umfrage höchstens eine Stimme, die er ändern oder zurückziehen kann, solange die Umfrage läuft.
_Vermeiden_: Vote, Antwort, Abgabe

**Auswahlmodus**:
Legt fest, ob eine Stimme genau eine Option (**Einzelauswahl**) oder beliebig viele Optionen ohne Obergrenze (**Mehrfachauswahl**) enthalten darf.
_Vermeiden_: Single-Choice/Multiple-Choice als Fachbegriff, Typ

### Sichtbarkeit und Ergebnis

**Zwischenergebnis**:
Die Anzahl der Stimmen je Option, solange die Umfrage läuft.
_Vermeiden_: Statistik, Auswertung

**Ergebnis**:
Das Zwischenergebnis zum Zeitpunkt, an dem die Umfrage beendet wurde; für Teilnehmer gelten dieselben Sichtbarkeitsregeln.
_Vermeiden_: Endstand, Auswertung

**Sichtbarkeit**:
Legt fest, was Teilnehmer vom Abstimmverhalten der anderen sehen: **offen** (Zwischenergebnis und wer welche Option gewählt hat) oder **verdeckt** (nur das Zwischenergebnis, weder Namen noch wer überhaupt abgestimmt hat). Der Ersteller sieht immer alles, und Teilnehmer einer verdeckten Umfrage werden darauf hingewiesen. Nach der ersten Stimme darf die Sichtbarkeit nur noch von offen auf verdeckt wechseln.
_Vermeiden_: öffentlich/privat, anonym (verdeckt ist nicht anonym: der Ersteller sieht die Namen)

### Lebenszyklus

**Fälligkeitsdatum**:
Optionaler Zeitpunkt (Datum und Uhrzeit, deutsche Zeit), zu dem eine Umfrage automatisch endet. Fehlt es, läuft die Umfrage ohne zeitliche Begrenzung, bis der Ersteller sie beendet.
_Vermeiden_: Deadline, Ablaufdatum, Frist

**Laufend / Beendet**:
Zustand einer Umfrage. Nur in einer laufenden Umfrage können Stimmen abgegeben oder geändert werden. Der Ersteller kann eine Umfrage jederzeit beenden, eine beendete Umfrage wieder öffnen (mit neuem Fälligkeitsdatum in der Zukunft oder ohne zeitliche Begrenzung) oder sie samt allen Stimmen löschen.
_Vermeiden_: offen/geschlossen (kollidiert mit der Sichtbarkeit „offen“), aktiv/inaktiv

**Gesperrte Struktur**:
Sobald eine Umfrage mindestens eine Stimme hat, können die Optionen nicht mehr geändert werden und die Sichtbarkeit nur noch verdeckter werden. Titel, Beschreibung, Fälligkeitsdatum und Auswahlmodus bleiben änderbar; der Wechsel von Mehrfach- zu Einzelauswahl ist nur erlaubt, solange keine Stimme mehr als eine Option enthält.
_Vermeiden_: Schreibschutz, Freeze
