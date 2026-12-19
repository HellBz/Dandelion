import type { ReactNode } from 'react';
import type { ViewProps } from '../nav';
import { Badge } from '../components';
import { staticT as t, useI18n } from '../i18n';
import mascotLeapingUrl from '../assets/dandelion-mascot-leaping-4pods.jpg';
import mascotPodsUrl from '../assets/dandelion-mascot-3pods.jpg';
import mascotSittingUrl from '../assets/dandelion-mascot-sitting.jpg';

function QuickStep(props: { number: number; title: string; children: ReactNode }) {
  const { t, tp, locale } = useI18n();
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
  const { t, tp, locale } = useI18n();
  return (
    <article className="card">
      <div className="card-title">{props.title}</div>
      <div className="card-meta">{props.children}</div>
    </article>
  );
}

function FlowNode(props: { title: string; text: string }) {
  const { t, tp, locale } = useI18n();
  return (
    <div className="docs-flow-node">
      <strong>{props.title}</strong>
      <span>{props.text}</span>
    </div>
  );
}

function NoteItem(props: { title: string; children: ReactNode }) {
  const { t, tp, locale } = useI18n();
  return (
    <div className="docs-note">
      <strong>{props.title}</strong>
      <div className="muted">{props.children}</div>
    </div>
  );
}

export function DocsView({ nav }: ViewProps) {
  const { t, tp, locale } = useI18n();
  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.docs')}</div>
          <div className="page-subtitle">
            {t('docs.subtitle')}</div>
        </div>
      </div>

      <div className="card docs-intro">
        <div className="docs-intro-layout">
          <div className="grow">
            <div className="card-title">{t('docs.intro.title')}</div>
            <div className="card-meta">
              {t('docs.intro.text')}</div>
            <div className="card-actions docs-intro-actions">
              <button type="button" className="btn" onClick={() => nav.go({ view: 'sites' })}>
                {t('docs.intro.openSites')}</button>
              <button type="button" className="btn primary" onClick={() => nav.go({ view: 'publish' })}>
                {t('nav.publish')}</button>
            </div>
          </div>
          <img
            className="docs-hero-mascot"
            src={mascotLeapingUrl}
            alt=""
            aria-hidden="true"
          />
        </div>
      </div>

      <section aria-labelledby="docs-quickstart">
        <h3 className="section-title" id="docs-quickstart">
          {t('dashboard.quickstart.title')}</h3>
        <div className="card">
          <div className="docs-mascot-split">
            <div className="docs-step-list grow">
              <QuickStep number={1} title={t('docs.quickstart.step1.title')}>
                {t('docs.quickstart.step1.text')}
              </QuickStep>
              <QuickStep number={2} title={t('docs.quickstart.step2.title')}>
                {t('docs.quickstart.step2.text')}
              </QuickStep>
              <QuickStep number={3} title={t('dashboard.onboarding.flow.action')}>
                {t('docs.quickstart.step3.text')}</QuickStep>
              <QuickStep number={4} title={t('docs.quickstart.step4.title')}>
                {t('docs.quickstart.step4.text')}
              </QuickStep>
              <QuickStep number={5} title={t('docs.quickstart.step5.title')}>
                {t('docs.quickstart.step5.text')}
              </QuickStep>
            </div>
            <img
              className="docs-inline-mascot"
              src={mascotPodsUrl}
              alt=""
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-concepts">
        <h3 className="section-title" id="docs-concepts">
          {t('docs.concepts.title')}</h3>
        <div className="grid-2">
          <ConceptCard title={t('nav.sites')}>
            {t('docs.concepts.sites.text')}</ConceptCard>
          <ConceptCard title={t('siteDetail.flows')}>
            {t('docs.concepts.flows.text')}</ConceptCard>
          <ConceptCard title={t('nav.forms')}>
            {t('docs.concepts.forms.text')}</ConceptCard>
          <ConceptCard title={t('docs.concepts.entries.title')}>
            {t('docs.concepts.entries.text')}</ConceptCard>
        </div>

        <div className="card">
          <div className="card-title">{t('docs.flow.title')}</div>
          <div className="card-meta">
            {t('docs.flow.subtitle')}</div>

          <div className="docs-flow" aria-label={t('docs.flow.aria')}>
            <FlowNode title={t('publish.wizard.form')} text={t('docs.flow.form.text')} />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title={t('history.table.entry')} text={t('docs.flow.entry.text')} />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title={t('docs.flow.mapping.title')} text={t('docs.flow.mapping.text')} />
            <span className="docs-flow-arrow">→</span>
            <FlowNode title={t('docs.flow.publish.title')} text={t('docs.flow.publish.text')} />
          </div>

          <div className="docs-note-list">
            <NoteItem title={t('docs.flow.note1.title')}>
              {t('docs.flow.note1.text')}</NoteItem>
            <NoteItem title={t('docs.flow.note2.title')}>
              {t('docs.flow.note2.text')}</NoteItem>
            <NoteItem title={t('docs.flow.note3.title')}>
              {t('docs.flow.note3.text')}</NoteItem>
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-notes">
        <h3 className="section-title" id="docs-notes">
          {t('docs.notes.title')}</h3>
        <div className="card">
          <div className="docs-mascot-split docs-mascot-split-top">
            <div className="docs-note-list grow">
              <NoteItem title={t('docs.notes.uploads.title')}>
                {t('docs.notes.uploads.text')}</NoteItem>
              <NoteItem title={t('docs.notes.submitPause.title')}>
                {t('docs.notes.submitPause.text')}</NoteItem>
              <NoteItem title={t('docs.notes.errors.title')}>
                {t('docs.notes.errors.text')}
              </NoteItem>
              <NoteItem title={t('docs.notes.av.title')}>
                {t('docs.notes.av.text')}
              </NoteItem>
              <NoteItem title={t('docs.notes.profiles.title')}>
                {t('docs.notes.profiles.text')}
              </NoteItem>
              <NoteItem title={t('docs.notes.browser.title')}>
                {t('docs.notes.browser.text')}</NoteItem>
            </div>
            <img
              className="docs-inline-mascot compact"
              src={mascotSittingUrl}
              alt=""
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-advanced">
        <h3 className="section-title" id="docs-advanced">
          {t('docs.advanced.title')}</h3>
        <div className="card">
          <div className="docs-note-list">
            <NoteItem title={t('docs.fieldMapping.title')}>
              {t('docs.fieldMapping.text')}</NoteItem>
            <NoteItem title={t('docs.apiSteps.title')}>
              {t('docs.apiSteps.text')}
              <pre className="settings-code mt-8">{`POST https://www.crealitycloud.com/api/cxy/v2/task/checkinV2
__cxy_token_={{cookie.model_token}}
__cxy_uid_={{cookie.model_user_id}}
__cxy_platform_=2
__cxy_app_id_=cxy-gen2
__cxy_requestid_={{uuid}}

Body: {}
Erwartung: msg = ok`}</pre>
            </NoteItem>
            <NoteItem title={t('docs.sessionData.title')}>
              {t('docs.sessionData.text')}</NoteItem>
            <NoteItem title={t('docs.sharing.title')}>
              {t('docs.sharing.text')}</NoteItem>
            <NoteItem title={t('docs.apiUsage.title')}>
              {t('docs.apiUsage.text')}
              <pre className="settings-code mt-8">{`# Alle Seiten auflisten
curl -H "x-api-key: DEIN-SCHLUESSEL" http://localhost:PORT/api/sites

# Veroeffentlichung starten
curl -X POST -H "x-api-key: DEIN-SCHLUESSEL" \\
  -H "content-type: application/json" \\
  -d "{\\"datasetId\\":\\"…\\",\\"siteIds\\":[\\"…\\"]}" \\
  http://localhost:PORT/api/publish

# Session-Schluessel eines Logins lesen (ohne Werte)
curl -H "x-api-key: DEIN-SCHLUESSEL" \\
  "http://localhost:PORT/api/sites/<seiten-id>/sessions"`}</pre>
            </NoteItem>
          </div>
        </div>
      </section>

      <section aria-labelledby="docs-integrations">
        <h3 className="section-title" id="docs-integrations">
          {t('docs.integrations.title')}</h3>
        <div className="grid-2">
          <article className="card docs-coming">
            <div className="card-header">
              <div>
                <div className="card-title">{t('docs.integrations.api.title')}</div>
                <div className="card-meta">{t('docs.integrations.api.subtitle')}</div>
              </div>
              <Badge color="green">{t('docs.integrations.available')}</Badge>
            </div>
            <div className="card-meta mt-8">{t('docs.integrations.api.text')}</div>
          </article>

          <article className="card docs-coming">
            <div className="card-header">
              <div>
                <div className="card-title">{t('settings.mcp.title')}</div>
                <div className="card-meta">{t('docs.integrations.mcp.subtitle')}</div>
              </div>
              <Badge color="green">{t('docs.integrations.available')}</Badge>
            </div>
            <div className="card-meta mt-8">{t('docs.integrations.mcp.text')}</div>
          </article>
        </div>
      </section>

      <section aria-labelledby="docs-languages">
        <h3 className="section-title" id="docs-languages">
          {t('docs.languages.title')}</h3>
        <div className="card">
          <div className="card-meta">{t('docs.languages.text')}</div>
          <div className="settings-endpoints-title mt-16">{t('docs.languages.exampleTitle')}</div>
          <pre className="settings-code">{`{
  "name": "Mein Deutsch",
  "code": "de-custom",
  "keys": {
    "nav.dashboard": "Übersicht",
    "nav.sites": "Meine Seiten",
    "common.save": "Speichern"
  }
}`}</pre>
        </div>
      </section>
    </div>
  );
}
