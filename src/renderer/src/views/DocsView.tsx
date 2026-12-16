import type { ReactNode } from 'react';
import type { ViewProps } from '../nav';
import { Badge } from '../components';

function QuickStep(props: { number: number; title: string; children: ReactNode }) {
  return (
    <div className="docs-step">
      <span className="step-num">{props.number}</span>
      <div className="grow">
        <strong>{props.title}</strong>
        <div className="muted">{props.children}</div>
      </div>
    </div>
  );
}

function ConceptCard(props: { title: string; children: ReactNode }) {
  return (
    <article className="card">
      <div className="card-title">{props.title}</div>
      <div className="card-meta">{props.children}</div>
    </article>
  );
}

function FlowNode(props: { title: string; text: string }) {
  return (
    <div className="docs-flow-node">
      <strong>{props.title}</strong>
      <span>{props.text}</span>
    </div>
  );
}

function NoteItem(props: { title: string; children: ReactNode }) {
  return (
    <div className="docs-note">
      <strong>{props.title}</strong>
      <div className="muted">{props.children}</div>
    </div>
  );
}

export function DocsView({ nav }: ViewProps) {
  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Hilfe</div>
          <div className="page-subtitle">
            Schnellstart, Grundprinzipien und praktische Hinweise für verlässliche Veröffentlichungen.
          </div>
        </div>
      </div>

      <div className="card docs-intro">
        <div className="flex-between wrap gap-16">
          <div className="grow">
            <div className="card-title">MultiPublish in einem Satz</div>
            <div className="card-meta">
              MultiPublish verbindet gespeicherte Inhalte mit aufgezeichneten Browser-Abläufen, damit du dieselben
              Veröffentlichungen nicht auf jeder Plattform erneut von Hand ausfüllen musst.
            </div>
          </div>
          <div className="card-actions">
            <button type="button" className="btn" onClick={() => nav.go({ view: 'sites' })}>
              Seiten öffnen
            </button>
            <button type="button" className="btn primary" onClick={() => nav.go({ view: 'publish' })}>
              Veröffentlichen
            </button>
          </div>
        </div>
      </div>

      <section aria-labelledby="docs-quickstart">
        <h3 className="section-title" id="docs-quickstart">
          Schnellstart
        </h3>
        <div className="card">
          <div className="docs-step-list">
            <QuickStep number={1} title="Seite anlegen">
              Öffne <strong>Seiten</strong> und wähle <strong>+ Neue Seite</strong>. Trage Name, Basis-URL und
              Login-URL der Plattform ein.
            </QuickStep>
            <QuickStep number={2} title="Einmal einloggen">
              Öffne die Detailansicht der Seite und klicke auf <strong>Login öffnen</strong>. Melde dich im echten
              Chrome-Fenster ganz normal an — inklusive CAPTCHA oder Zwei-Faktor-Anmeldung. Das Profil merkt sich die
              Anmeldung. Zeichne erst danach Abläufe auf, sonst wird der Login mitaufgezeichnet.
            </QuickStep>
            <QuickStep number={3} title="Ablauf aufzeichnen">
              Lege einen Ablauf mit der Upload- oder Formular-URL an und starte die Aufzeichnung. Führe den Vorgang
              einmal vollständig aus, stoppe danach die Aufzeichnung und ordne im Editor dynamische Texte,
              Datei-Quellen und den Absenden-Schritt zu.
            </QuickStep>
            <QuickStep number={4} title="Formular und Eintrag vorbereiten">
              Baue unter <strong>Formulare</strong> die benötigten Felder zusammen und fülle einen Eintrag mit Titel,
              Beschreibung, Tags, Bildern und Dateien aus.
            </QuickStep>
            <QuickStep number={5} title="Veröffentlichen">
              Starte den Assistenten unter <strong>Veröffentlichen</strong>, wähle Formular, Eintrag und Zielseiten
              aus und sende ab. MultiPublish arbeitet die Ziele nacheinander ab und dokumentiert alles im Verlauf.
            </QuickStep>
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-concepts">
        <h3 className="section-title" id="docs-concepts">
          Konzepte erklärt
        </h3>
        <div className="grid-2">
          <ConceptCard title="Seiten">
            Eine Seite ist eine Zielplattform wie Creality Cloud oder Printables. Sie enthält die Adressen, ihre
            aufgezeichneten Abläufe und ein eigenes, dauerhaftes Browser-Profil für den Login.
          </ConceptCard>
          <ConceptCard title="Abläufe">
            Ein Ablauf ist die aufgezeichnete Schrittfolge auf einer Seite: Navigation, Klicks, Eingaben, Wartezeiten
            und Uploads. In den Schritten steckt auch, welche Daten später dynamisch aus einem Eintrag eingesetzt
            werden.
          </ConceptCard>
          <ConceptCard title="Formulare">
            Ein Formular beschreibt, welche Angaben ein Inhalt braucht — zum Beispiel Titel, Kurzbeschreibung,
            Beschreibung, Tags, Bilder, Dateien oder eigene Zusatzfelder. Pflichtfelder verhindern unvollständige
            Veröffentlichungen.
          </ConceptCard>
          <ConceptCard title="Einträge">
            Ein Eintrag ist ein ausgefülltes Formular mit den konkreten Inhalten eines Modells oder Beitrags. Er
            bleibt gespeichert und kann für beliebig viele Zielseiten wiederverwendet werden.
          </ConceptCard>
        </div>

        <div className="card">
          <div className="card-title">So fließen die Daten</div>
          <div className="card-meta">
            Das Formular ist die Struktur, der Eintrag liefert die Inhalte, das Ablauf-Mapping verbindet beides mit
            der Zielseite.
          </div>

          <div className="docs-flow" aria-label="Datenfluss von Formular bis Veröffentlichung">
            <FlowNode title="Formular" text="definiert Felder" />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title="Eintrag" text="enthält Werte und Dateien" />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title="Ablauf-Mapping" text="ordnet Felder den Schritten zu" />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title="Veröffentlichung" text="füllt die Webseite automatisch" />
          </div>

          <div className="docs-note-list">
            <NoteItem title="Formular und Eintrag sind plattformunabhängig">
              Du pflegst Titel, Texte, Tags und Dateien nur an einer Stelle. Dieselben Daten können auf mehreren
              Seiten verwendet werden.
            </NoteItem>
            <NoteItem title="Das Mapping gehört zum jeweiligen Ablauf">
              Jede Plattform fragt Informationen anders ab. Darum wird pro aufgezeichnetem Ablauf festgelegt, welcher
              Schritt welches Formularfeld oder welche Dateiart verwendet.
            </NoteItem>
            <NoteItem title="Der Veröffentlichungs-Assistent kombiniert alles">
              Beim Senden wählst du einen Eintrag und einen oder mehrere Ziel-Abläufe. MultiPublish übergibt die Werte
              des Eintrags an die passenden Schritte und protokolliert Status, Log und erfasste Ergebnis-URLs im
              Verlauf.
            </NoteItem>
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-notes">
        <h3 className="section-title" id="docs-notes">
          Wichtige Hinweise
        </h3>
        <div className="card">
          <div className="docs-note-list">
            <NoteItem title="Uploads brauchen keine Dateidialoge">
              Richtig eingerichtete Upload-Schritte schreiben die Dateien aus dem Eintrag direkt in die Dateifelder
              der Webseite. Beim Abspielen muss kein Windows-Dialog bestätigt werden. Falls doch ein nativer Dialog
              hängen bleibt, schließe ihn und prüfe den betroffenen Upload-Schritt.
            </NoteItem>
            <NoteItem title="Die Absenden-Pause ist eine Sicherheit">
              Vor dem finalen Veröffentlichen hält der Ablauf an. Kontrolliere im Browser alle Angaben und bestätige
              dann in der App — oder sende selbst im Browser ab und wähle die entsprechende Bestätigung. So vermeidest
              du ungeprüfte Beiträge.
            </NoteItem>
            <NoteItem title="Bei Fehlern zuerst den Verlauf lesen">
              Klicke im <strong>Verlauf</strong> auf den betroffenen Lauf. Das Log zeigt den letzten erfolgreichen
              Schritt, den fehlgeschlagenen Schritt und die gemeldete Ursache. Ein Timeout bedeutet meist, dass sich
              ein Element geändert hat, unsichtbar ist oder ein Warte-Schritt fehlt. Passe den Schritt an und teste
              erneut, statt denselben Lauf unverändert oft zu wiederholen.
            </NoteItem>
            <NoteItem title="AVG und andere Antivirus-Programme können Browser-Automation blockieren">
              Wenn Chrome nicht startet, Profile nicht gespeichert werden oder Eingaben ohne erkennbaren Grund
              stecken bleiben, prüfe die Protokolle deiner Sicherheitssoftware. Lege gezielt Ausnahmen für den
              MultiFile-Installationsordner und <span className="mono">%APPDATA%\multifile</span> fest, statt den
              Schutz komplett abzuschalten.
            </NoteItem>
            <NoteItem title="Browser-Profile speichern deine Logins">
              Jede Seite besitzt ein eigenes Chrome-Profil unter{' '}
              <span className="mono">%APPDATA%\multifile\profiles</span>. Cookies und Anmeldungen bleiben dadurch auch
              nach einem Neustart erhalten. Lösche diese Ordner nicht versehentlich; bei einer abgelaufenen Sitzung
              genügt meist ein erneutes <strong>Login öffnen</strong>.
            </NoteItem>
            <NoteItem title="Laufende Browser nicht unkontrolliert schließen">
              Während eines Laufs solltest du das automatisierte Browserfenster nicht schließen oder dieselbe Seite
              parallel intensiv selbst bedienen. Nutze die vorgesehene Pause, wenn du eingreifen möchtest.
            </NoteItem>
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-integrations">
        <h3 className="section-title" id="docs-integrations">
          Schnittstellen
        </h3>
        <div className="grid-2">
          <article className="card docs-coming">
            <div className="card-header">
              <div>
                <div className="card-title">API</div>
                <div className="card-meta">Lokale HTTP-Schnittstelle für externe Programme</div>
              </div>
              <Badge color="green">Verfügbar</Badge>
            </div>
            <div className="card-meta mt-8">
              Die lokale REST-API lässt sich unter <strong>Einstellungen</strong> per Schalter aktivieren. Dort
              findest du den API-Schlüssel, den Port und die Endpunkt-Übersicht. Externe Programme können damit
              Seiten, Einträge und Formular-Vorlagen lesen, Veröffentlichungen starten
              (<span className="mono">POST /api/publish</span>) und den Status der Läufe abfragen.
            </div>
          </article>

          <article className="card docs-coming">
            <div className="card-header">
              <div>
                <div className="card-title">MCP-Server</div>
                <div className="card-meta">Direkte Anbindung für KI-Assistenten</div>
              </div>
              <Badge color="green">Verfügbar</Badge>
            </div>
            <div className="card-meta mt-8">
              Der MCP-Server (ebenfalls unter <strong>Einstellungen</strong> aktivierbar) stellt KI-Assistenten
              die Werkzeuge <span className="mono">publish_model</span>, <span className="mono">list_sites</span>,{' '}
              <span className="mono">list_datasets</span> und <span className="mono">get_run_status</span> bereit —
              Anweisungen wie „veröffentliche Modell X auf Seite Y“ werden damit möglich. Die fertige
              Client-Konfiguration zum Kopieren zeigt die Einstellungen-Seite.
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
