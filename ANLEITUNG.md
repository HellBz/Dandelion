# MultiFile — Benutzeranleitung

MultiFile automatisiert wiederkehrende Browser-Abläufe: Einmal aufzeichnen, beliebig oft abspielen — zum Beispiel 3D-Modelle mit denselben Daten auf mehreren Webseiten hochladen.

## Die Grundidee

```
Seiten (wohin?)  +  Datensätze (was?)  +  Abläufe (wie?)  =  Veröffentlichen
```

- **Seite**: Eine Webseite, auf der du etwas posten willst (z. B. Creality Cloud). Du loggst dich einmal ein — die Anmeldung bleibt dauerhaft gespeichert.
- **Ablauf**: Die aufgezeichnete Schrittfolge auf dieser Seite (Klicks, Eingaben, Uploads).
- **Datensatz**: Deine wiederverwendbaren Daten — Titel, Beschreibung, Tags, Bilder, STL-/Druckdateien.
- **Veröffentlichen**: Datensatz + Zielseiten auswählen → MultiFile spielt die Abläufe automatisch ab.

## Ersteinrichtung einer Seite

1. **Seiten → „Neue Seite"** — Name und Adresse der Webseite eintragen.
2. **Einloggen**: Auf der Seiten-Detailansicht „Login öffnen" klicken. Ein echter Chrome-Browser öffnet sich. Dort ganz normal einloggen (auch CAPTCHA und 2FA). Das Browser-Profil speichert die Anmeldung dauerhaft — beim nächsten Mal bist du automatisch eingeloggt.
3. **Ablauf aufzeichnen** — *wichtig: erst einloggen, dann aufzeichnen*, sonst wird der Login mitaufgezeichnet:
   - Neuen Ablauf anlegen → „Aufzeichnen" klicken.
   - Der Browser öffnet die Seite. Führe den Upload einmal komplett von Hand durch: Buttons klicken, Texte eintippen (Platzhalter reichen), Dateien hochladen.
   - MultiFile zeichnet jede Aktion als Schritt auf — mit mehreren redundanten „Fingerabdrücken" pro Element, damit es später zuverlässig wiedergefunden wird.
   - Aufzeichnung stoppen → die Schritte erscheinen in der Liste.
4. **Schritte nachbearbeiten** — der wichtigste Schritt:
   - Bei Text-Eingaben: festen Text durch **Datensatzfelder** ersetzen (z. B. `Titel`, `Beschreibung`, `Tags`).
   - Bei Uploads: Datei-Quelle auf `Bilder` oder `Dateien` des Datensatzes setzen.
   - Schritte, die den Upload absenden, als **Absenden** markieren — ab da wartet MultiFile auf deine Bestätigung, bevor wirklich veröffentlicht wird.
   - Bei Tags einstellen, ob die Seite `#`-Hashtags braucht und ob Tags mit Enter bestätigt werden.
5. **Testlauf**: Im Ablauf-Editor unten einen Testdatensatz wählen und „Testlauf" starten. Du siehst live, welcher Schritt läuft. Vor dem echten Absenden hält der Ablauf an und fragt dich.

## Datensätze

Unter **Datensätze** legst du deine Inhalte an: Titel, Beschreibung, Tags, Bilder, Dateien (STL/3MF/G-Code). Einmal angelegt, beliebig oft verwendbar.

## Veröffentlichen

1. **Veröffentlichen** → Datensatz wählen → Zielseiten ankreuzen.
2. MultiFile arbeitet die Seiten nacheinander ab: Browser öffnet sich (du bist bereits eingeloggt), der Ablauf füllt alles aus.
3. Vor jedem finalen Absenden hält die App an: Du kannst im Browser alles kontrollieren und dann bestätigen — oder selbst im Browser absenden und in der App „Habe selbst geklickt" wählen.
4. Der **Verlauf** speichert pro Seite: Erfolg/Fehler, Zeitpunkt und die **URL des veröffentlichten Beitrags**.

## Wenn etwas nicht klappt

- **Ein Element wird nicht gefunden**: Die Seite hat ihr Layout geändert. Im Ablauf-Editor den betroffenen Schritt bearbeiten → „Element neu wählen" → im Browser auf das Element klicken. Fertig — der Rest bleibt gleich.
- **Nicht mehr eingeloggt**: Manche Seiten melden dich nach Wochen ab. Einfach erneut „Login öffnen" und einloggen.
- **CAPTCHA erscheint beim Upload**: Im Browser von Hand lösen — der Ablauf wartet an der Bestätigungsstelle ohnehin auf dich.

## Wo liegen meine Daten?

Alles lokal unter `%APPDATA%\multifile\`:
- `data\` — Seiten, Abläufe, Datensätze, Verlauf (JSON-Dateien)
- `profiles\` — Browser-Profile mit den gespeicherten Anmeldungen

Nichts wird an Dritte gesendet.
