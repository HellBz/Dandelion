# Dandelion — Benutzeranleitung

**Publish once. Spread everywhere.**

Dandelion automatisiert wiederkehrende Browser-Abläufe: Einmal aufzeichnen, beliebig oft abspielen — zum Beispiel 3D-Modelle mit denselben Daten auf mehreren Webseiten hochladen oder tägliche Check-ins erledigen, ohne alles mehrfach einzutippen.

## Die Grundidee

```
Seiten (wohin?)  +  Formulare & Einträge (was?)  +  Abläufe (wie?)  =  Veröffentlichen
```

- **Seite**: Eine Webseite, auf der du etwas posten willst (z. B. Creality Cloud). Du loggst dich einmal ein — die Anmeldung bleibt dauerhaft gespeichert.
- **Logins**: Pro Seite kannst du **mehrere Accounts** hinterlegen — jeder mit eigenem Browser-Profil und eigenen Cookies. So nutzt du denselben Ablauf für mehrere Benutzerkonten.
- **Formular**: Deine selbst zusammengestellte Eingabemaske. Du bestimmst, welche Felder es gibt — z. B. Titel, Beschreibung, Tags, Bilder, Dateien und eigene Textfelder. Für reine Klick-Abläufe (Check-ins) brauchst du gar kein Formular.
- **Eintrag**: Die ausgefüllten Daten eines Formulars. Einträge bleiben gespeichert und sind wiederverwendbar.
- **Ablauf**: Die aufgezeichnete Schrittfolge auf einer Seite (Klicks, Eingaben, Uploads).
- **Veröffentlichen**: Ein Assistent führt dich in vier Schritten — Dandelion spielt die Abläufe dann automatisch ab.

## Ersteinrichtung einer Seite

1. **Seiten → „Neue Seite"** — Name und Adresse der Webseite eintragen.
2. **Einloggen**: In der Seiten-Detailansicht unter **Logins** einen Login anlegen und „Jetzt anmelden" klicken. Ein echter Chrome-Browser öffnet sich. Dort ganz normal einloggen (auch CAPTCHA und 2FA). Das Browser-Profil speichert die Anmeldung dauerhaft — beim nächsten Mal bist du automatisch eingeloggt.
3. **Ablauf aufzeichnen** — ⚠️ wichtig: erst einloggen, dann aufzeichnen, sonst wird der Login mitaufgezeichnet:
   - Neuen Ablauf anlegen → „Aufzeichnen" klicken.
   - Der Browser öffnet die Seite. Führe den Upload einmal komplett von Hand durch: Buttons klicken, Texte eintippen (Platzhalter reichen), Dateien hochladen.
   - Dandelion zeichnet jede Aktion als Schritt auf — mit mehreren redundanten „Fingerabdrücken" pro Element, damit es später zuverlässig wiedergefunden wird.
   - Aufzeichnung stoppen → die Schritte erscheinen in der Liste.
4. **Schritte nachbearbeiten** — der wichtigste Schritt:
   - Bei Text-Eingaben: festen Text durch **Formularfelder** ersetzen (z. B. `Titel`, `Beschreibung`, `Tags`). An dieser Stelle fügt Dandelion später die Daten aus deinem Eintrag ein.
   - Bei Uploads: Datei-Quelle passend wählen — z. B. `Dateien der Art: Modell` für STL oder `Bilder der Rolle: Cover` für Titelbilder.
   - Schritte, die den Upload absenden, als **Absenden** markieren — ab da wartet Dandelion auf deine Bestätigung, bevor wirklich veröffentlicht wird.
   - Bei Tags einstellen, ob die Seite `#`-Hashtags braucht und ob Tags mit Enter bestätigt werden.
   - **Optional** markierte Schritte brechen den Lauf nicht ab, wenn das Element fehlt — ideal für Cookie-Banner oder „nur manchmal vorhandene" Dialoge.
5. **Testlauf**: Im Ablauf-Editor unten „Testlauf" starten — mit einem Eintrag oder ganz ohne („Kein Eintrag", für reine Klickabläufe). Du siehst live, welcher Schritt läuft. Vor dem echten Absenden hält der Ablauf an und fragt dich.

## Mehrere Accounts (Multi-Login)

Pro Seite beliebig viele Logins — z. B. mehrere Creality-Accounts:

1. Seiten-Detailansicht → Bereich **Logins** → „Login hinzufügen".
2. Jeden Login einmal manuell anmelden („Jetzt anmelden") — Cookies bleiben pro Login getrennt gespeichert.
3. Beim Veröffentlichen wählst du pro Seite den Login im Dropdown — oder hakst **„Für alle Logins ausführen"** an: Derselbe Ablauf läuft dann nacheinander für jeden Account.
4. Der Verlauf zeigt pro Lauf, mit welchem Login er gelaufen ist.

Typischer Anwendungsfall: **täglicher Check-in auf allen Accounts** — ein Ablauf, ein Klick, alle eingecheckt.

## Formulare

Ein Formular legt fest, welche Daten deine Veröffentlichungen brauchen. Du stellst es selbst zusammen:

1. **Formulare → „Neues Formular"** anlegen, z. B. „3D-Modell".
2. Felder aus der **Palette** hinzufügen: Titel, Kurzbeschreibung, Beschreibung, Tags, Bilder, Dateien.
3. Bei Bedarf **eigene Textfelder** ergänzen, etwa „Material" oder „Druckzeit".
4. Felder als **Pflichtfeld** markieren, die nie fehlen dürfen.

Leere Formulare sind erlaubt — und für reine Klickabläufe brauchst du nicht mal die: Beim Testlauf oder Zeitplan-Job einfach „Kein Eintrag" wählen.

## Einträge

Ein Eintrag ist ein ausgefülltes Formular: Titel, Beschreibung, Tags, Bilder und Dateien eines konkreten Modells. Einträge bleiben gespeichert und lassen sich beliebig oft wiederverwenden — einmal eingetippt, nie wieder eintippen.

## Veröffentlichen

Der Assistent führt dich in vier Schritten:

1. **Formular wählen** — z. B. „3D-Modell".
2. **Daten** — einen gespeicherten Eintrag laden oder die Felder frisch ausfüllen. Deine Eingaben werden automatisch gespeichert und stehen beim nächsten Mal als Eintrag bereit.
3. **Zielseiten wählen** — die gewünschten Seiten ankreuzen, pro Seite den Login wählen oder „für alle Logins".
4. **Senden** — Dandelion arbeitet die Seiten nacheinander ab: Der Browser öffnet sich (du bist bereits eingeloggt), der Ablauf füllt alles aus.

Vor jedem finalen Absenden hält die App an: Du kannst im Browser alles kontrollieren und dann bestätigen — oder selbst im Browser absenden und in der App „Habe selbst geklickt" wählen.

Der **Verlauf** speichert pro Seite: Erfolg/Fehler, Zeitpunkt, Login und die **URL des veröffentlichten Beitrags**.

## Zeitplan & Autostart — die App läuft von allein

Unter **Einstellungen → Zeitplan** legst du Jobs an, die Abläufe automatisch ausführen:

- **Beim Programmstart** — einmalig etwa 10 Sekunden nach dem App-Start
- **Täglich um** — z. B. jeden Morgen um 09:00
- **Wöchentlich** — an bestimmten Wochentagen zu einer Uhrzeit
- **Alle X Minuten** — wiederkehrendes Intervall (mindestens 5 Minuten)

Pro Job wählst du Seite, Ablauf, Login (oder „alle Logins") und optional einen Eintrag. Die Übersicht zeigt den **nächsten Lauf** jedes Jobs.

Kombiniert mit **„Mit Windows starten"** (Einstellungen → Autostart) wird die App vollautomatisch: Windows startet → Dandelion startet → die Check-ins laufen um die geplante Zeit — du musst nichts tun.

**Sicherheitsregeln**, die immer gelten:
- Automatische Läufe senden **niemals** final ab — Absende-Schritte enden in der Bestätigungspause.
- Verpasste Läufe (PC war aus) werden **nicht** nachgeholt.
- Mit aktivem **Headless-Modus** (Einstellungen) laufen die Jobs unsichtbar im Hintergrund.

## Einstellungen

- **Sprache**: 20 Sprachen eingebaut, Umschaltung sofort wirksam. Eigene Sprachpakete kannst du als JSON exportieren, anpassen und wieder importieren.
- **Design**: Unten links in der Navigation — Umschalten zwischen Dunkel und Hell.
- **Headless-Modus**: Browser unsichtbar im Hintergrund laufen lassen.
- **API & MCP**: Schaltbare Schnittstellen (mit API-Schlüssel), damit andere Programme oder KI-Assistenten Dandelion fernsteuern können — z. B. „veröffentliche das Modell auf allen Accounts".
- **Autostart**: Dandelion startet mit Windows.
- **Zeitplan**: siehe oben.

## Wenn etwas nicht klappt

- **Ein Element wird nicht gefunden**: Die Seite hat ihr Layout geändert. Im Ablauf-Editor den betroffenen Schritt bearbeiten → „Element neu wählen" → im Browser auf das Element klicken. Fertig — der Rest bleibt gleich.
- **Nicht mehr eingeloggt**: Manche Seiten melden dich nach Wochen ab. Bei dem betroffenen Login einfach erneut „Jetzt anmelden" und einloggen.
- **CAPTCHA erscheint beim Upload**: Im Browser von Hand lösen — der Ablauf wartet an der Bestätigungsstelle ohnehin auf dich.
- **Ein optionaler Schritt wird übersprungen**: Das ist normal und gewollt — z. B. wenn der Cookie-Banner schon akzeptiert wurde oder der Check-in heute schon erledigt ist.

## Wo liegen meine Daten?

Alles lokal unter `%APPDATA%\Dandelion\`:
- `data\` — Seiten, Abläufe, Formulare, Einträge, Logins, Zeitplan, Verlauf (JSON-Dateien)
- `profiles\` — Browser-Profile mit den gespeicherten Anmeldungen (pro Seite und Login getrennt)
- `languages\` — deine importierten eigenen Sprachpakete

Beim ersten Start nach der Umbenennung kopiert Dandelion vorhandene Daten automatisch aus `%APPDATA%\MultiPublish` (oder älter `%APPDATA%\multifile`). Die alten Ordner bleiben dabei unverändert erhalten.

Nichts wird an Dritte gesendet.
