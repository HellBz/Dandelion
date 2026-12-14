/** Verifiziert: getPage()/newPage() erzeugen keine unnoetigen Zusatz-Tabs mehr */
import { sessionManager } from '../src/main/browser/sessionManager';
import { storage } from '../src/main/storage';

async function main() {
  const siteId = 'test-session-pages';
  let failures = 0;
  const check = (name: string, ok: boolean) => {
    console.log((ok ? '✓' : '✗') + ' ' + name);
    if (!ok) failures++;
  };

  // 1. Frischer Launch + getPage → genau 1 Tab (der leere Start-Tab wird wiederverwendet)
  const page = await sessionManager.getPage(siteId);
  await page.goto('data:text/html,<h1>test</h1>');
  const ctx = await sessionManager.getContext(siteId);
  const count1 = ctx.pages().length;
  check(`nach getPage+goto nur 1 Tab offen (ist: ${count1})`, count1 === 1);

  // 2. Erneutes getPage → derselbe Tab, immer noch 1
  const page2 = await sessionManager.getPage(siteId);
  check('erneutes getPage gibt denselben Tab', page2 === page);
  check('immer noch nur 1 Tab', ctx.pages().length === 1);

  // 3. Run-Tab (newPage) bei benutztem Browser → echter zweiter Tab (Nutzer-Tab bleibt unberuehrt)
  const runPage = await sessionManager.newPage(siteId);
  check('newPage erstellt dedizierten Run-Tab bei benutzten Tabs', runPage !== page && ctx.pages().length === 2);
  await runPage.close();

  await sessionManager.closeAll();

  // 4. Frischer Browser + newPage direkt → leerer Start-Tab wird wiederverwendet, kein Doppel-Tab
  const site2 = 'test-session-fresh';
  const rp = await sessionManager.newPage(site2);
  const ctx2 = await sessionManager.getContext(site2);
  check(`newPage auf frischem Browser: nur 1 Tab (ist: ${ctx2.pages().length})`, ctx2.pages().length === 1);
  check('und es ist der wiederverwendete Start-Tab', rp.url() === 'about:blank');

  await sessionManager.closeAll();
  console.log(failures === 0 ? 'SESSION-TAB-TEST BESTANDEN' : `${failures} FEHLER`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
