# „Verdeckt“ wird in der Oberfläche durchgesetzt, nicht in den Zugriffsregeln

Die Zugriffsregeln der Artefakt-Datenablage hängen nur an der Freigabestufe einer Person, nicht an Feldern einer Umfrage. Der Ersteller ist ein gewöhnlicher Teilnehmer, er muss aber die Stimmen seiner Umfrage lesen, um sie auszuwerten. Deshalb sind alle Stimmen für alle Teilnehmer lesbar abgelegt, und die Seite blendet bei verdeckten Umfragen Namen und Teilnehmerliste aus. Wer die Rohdaten im Browser untersucht, kann bei einer verdeckten Umfrage trotzdem sehen, wer was gewählt hat. Für die Planung interner Events nehmen wir das in Kauf.

## Considered Options

- **Stimmen nur für Editoren lesbar (`read: "admin"`)**: verworfen, weil der Ersteller dann seine eigene Umfrage nicht auswerten könnte.
- **Stimmen im privaten Bereich jeder Person (`data/users/<id>/`)**: verworfen, weil dann niemand zählen kann, auch der Ersteller nicht.

## Consequences

- Verdeckte Umfragen eignen sich nicht für vertrauliche oder personalrelevante Abfragen. Die Oberfläche sagt deshalb nur „für andere Teilnehmer nicht sichtbar“ und nie „anonym“.
- Ebenso wird in der Oberfläche geregelt, wer Optionen ändern darf und dass nach dem Ende keine Stimmen mehr zählen. Die Auswertung verwirft Stimmen, die nicht zum Auswahlmodus passen.
