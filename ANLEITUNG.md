# MultiFile — Benutzeranleitung

MultiFile automatisiert wiederkehrende Browser-Abläufe: Einmal aufzeichnen, beliebig oft abspielen — zum Beispiel 3D-Modelle mit denselben Daten auf mehreren Webseiten hochladen, ohne alles mehrfach einzutippen.

## Die Grundidee

```
Seiten (wohin?)  +  Formulare & Einträge (was?)  +  Abläufe (wie?)  =  Veröffentlichen
```

- **Seite**: Eine Webseite, auf der du etwas posten willst (z. B. Creality Cloud). Du loggst dich einmal ein — die Anmeldung bleibt dauerhaft gespeichert.
- **Formular**: Deine selbst zusammengestellte Eingabemaske. Du bestimmst, welche Felder es gibt — z. B. Titel, Beschreibung, Tags, Bilder, Dateien und eigene Textfelder.
- **Eintrag**: Die ausgefüllten Daten eines Formulars. Einträge bleiben gespeichert und sind wiederverwendbar.
- **Ablauf**: Die aufgezeichnete Schrittfolge auf einer Seite (Klicks, Eingaben, Uploads).
- **Veröffentlichen**: Ein Assistent führt dich in vier Schritten — MultiFile spielt die Abläufe dann automatisch ab.

## Ersteinrichtung einer Seite

1. **Seiten → „Neue Seite"** — Name und Adresse der Webseite eintragen.
2. **Einloggen**: Auf der Seiten-Detailansicht „Login öffnen" klicken. Ein echter Chrome-Browser öffnet sich. Dort ganz normal einloggen (auch CAPTCHA und 2FA). Das Browser-Profil speichert die Anmeldung dauerhaft — beim nächsten Mal bist du automatisch eingeloggt.
3. **Ablauf aufzeichnen** — ⚠️ wichtig: erst einloggen, dann aufzeichnen, sonst wird der Login mitaufgezeichnet:
   - Neuen Ablauf anlegen → „Aufzeichnen" klicken.
   - Der Browser öffnet die Seite. Führe den Upload einmal komplett von Hand durch: Buttons klicken, Texte eintippen (Platzhalter reichen), Dateien hochladen.
   - MultiFile zeichnet jede Aktion als Schritt auf — mit mehreren redundanten „Fingerabdrücken" pro Element, damit es später zuverlässig wiedergefunden wird.
   - Aufzeichnung stoppen → die Schritte erscheinen in der Liste.
4. **Schritte nachbearbeiten** — der wichtigste Schritt:
   - Bei Text-Eingaben: festen Text durch **Formularfelder** ersetzen (z. B. `Titel`, `Beschreibung`, `Tags`). An dieser Stelle fügt MultiFile später die Daten aus deinem Eintrag ein.
   - Bei Uploads: Datei-Quelle auf `Bilder` oder `Dateien` setzen.
   - Schritte, die den Upload absenden, als **Absenden** markieren — ab da wartet MultiFile auf deine Bestätigung, bevor wirklich veröffentlicht wird.
   - Bei Tags einstellen, ob die Seite `#`-Hashtags braucht und ob Tags mit Enter bestätigt werden.
5. **Testlauf**: Im Ablauf-Editor unten „Testlauf" starten. Du siehst live, welcher Schritt läuft. Vor dem echten Absenden hält der Ablauf an und fragt dich.

## Formulare

Ein Formular legt fest, welche Daten deine Veröffentlichungen brauchen. Du stellst es selbst zusammen:

1. **Formulare → „Neues Formular"** anlegen, z. B. „3D-Modell".
2. Felder aus der **Palette** hinzufügen: Titel, Kurzbeschreibung, Beschreibung, Tags, Bilder, Dateien.
3. Bei Bedarf **eigene Textfelder** ergänzen, etwa „Material" oder „Druckzeit".
4. Felder als **Pflichtfeld** markieren, die nie fehlen dürfen.

Du kannst mehrere Formulare anlegen — zum Beispiel für unterschiedliche Arten von Inhalten.

## Einträge

Ein Eintrag ist ein ausgefülltes Formular: Titel, Beschreibung, Tags, Bilder und Dateien eines konkreten Modells. Einträge bleiben gespeichert und lassen sich beliebig oft wiederverwenden — einmal eingetippt, nie wieder eintippen.

## Veröffentlichen

Der Assistent führt dich in vier Schritten:

1. **Formular wählen** — z. B. „3D-Modell".
2. **Daten** — einen gespeicherten Eintrag laden oder die Felder frisch ausfüllen. Deine Eingaben werden automatisch gespeichert und stehen beim nächsten Mal als Eintrag bereit.
3. **Zielseiten wählen** — die gewünschten Seiten ankreuzen.
4. **Senden** — MultiFile arbeitet die Seiten nacheinander ab: Der Browser öffnet sich (du bist bereits eingeloggt), der Ablauf füllt alles aus.

Vor jedem finalen Absenden hält die App an: Du kannst im Browser alles kontrollieren und dann bestätigen — oder selbst im Browser absenden und in der App „Habe selbst geklickt" wählen.

Der **Verlauf** speichert pro Seite: Erfolg/Fehler, Zeitpunkt und die **URL des veröffentlichten Beitrags**.

## Wenn etwas nicht klappt

- **Ein Element wird nicht gefunden**: Die Seite hat ihr Layout geändert. Im Ablauf-Editor den betroffenen Schritt bearbeiten → „Element neu wählen" → im Browser auf das Element klicken. Fertig — der Rest bleibt gleich.
- **Nicht mehr eingeloggt**: Manche Seiten melden dich nach Wochen ab. Einfach erneut „Login öffnen" und einloggen.
- **CAPTCHA erscheint beim Upload**: Im Browser von Hand lösen — der Ablauf wartet an der Bestätigungsstelle ohnehin auf dich.

## Wo liegen meine Daten?

Alles lokal unter `%APPDATA%\multifile\`:
- `data\` — Seiten, Abläufe, Formulare, Einträge, Verlauf (JSON-Dateien)
- `profiles\` — Browser-Profile mit den gespeicherten Anmeldungen

Nichts wird an Dritte gesendet.
