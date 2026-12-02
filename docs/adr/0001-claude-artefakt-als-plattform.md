# Claude-Artefakt als Plattform statt eigener Azure-App

Die Umfrageplanung läuft als Claude-Artefakt: Die Seite wird von claude.ai ausgeliefert, Umfragen und Stimmen liegen in der Dokumentablage des Artefakts (keine klassische Datenbank), und Teilnehmer werden über ihren Claude-Login der FISP-Organisation erkannt. Wir haben uns dagegen entschieden, eine eigene App auf Azure (Static Web Apps, Functions, Table Storage) zu betreiben, weil alle Teilnehmer ohnehin einen Claude-Zugang in der Organisation haben und wir so Hosting, Login und Speicherung nicht selbst bauen müssen.

## Considered Options

- **Eigene App auf Azure mit Table Storage, Name frei eingeben**: verworfen, weil kein Login möglich war; Teilnehmer hätten sich als andere ausgeben und mehrfach abstimmen können.
- **Artefakt-Seite, die Azure Table Storage aufruft**: verworfen, weil die Seite dafür Zugangsdaten bräuchte, die im Seitencode nicht geheim bleiben.

## Consequences

- Nur Personen mit Claude-Zugang in der FISP-Organisation (oder eingeladene Gäste) können den Umfragelink öffnen.
- Ob jemand abstimmen darf, hängt an der Freigabe des Artefakts. Das legt der Betreiber in claude.ai fest, nicht der Code.
- „Verdeckt“ ist durch Zugriffsregeln abgesichert, nicht durch Verschlüsselung. Wer Inhaber oder Editor des Artefakts ist, kann technisch alle Stimmen lesen.
- Ein späterer Umzug auf eigene Infrastruktur bedeutet Datenexport und einen neuen Login-Mechanismus.
