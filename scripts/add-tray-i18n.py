import re, os

T = {
'de': ('Im Hintergrund weiterlaufen (System-Tray)',
       'Beim Schließen des Fensters beendet sich die App nicht, sondern läuft unsichtbar im System-Tray weiter — Zeitpläne und Check-ins laufen zuverlässig weiter. Beenden jederzeit über das Tray-Menü.',
       'Beim Schließen im Hintergrund weiterlaufen'),
'en': ('Keep running in background (system tray)',
       'Closing the window does not quit the app — it keeps running in the system tray so schedules and check-ins run reliably. Quit anytime via the tray menu.',
       'Keep running in background when closed'),
'cs': ('Běžet na pozadí (systémová lišta)',
       'Zavření okna aplikaci neukončí — běží dál v systémové liště, takže plány a check-iny spolehlivě běží. Ukončit lze kdykoli přes nabídku lišty.',
       'Při zavření běžet na pozadí'),
'da': ('Kør videre i baggrunden (systembakke)',
       'Når vinduet lukkes, afsluttes appen ikke — den kører videre i systembakken, så tidsplaner og check-ins kører pålideligt. Afslut altid via bakkemenuen.',
       'Kør videre i baggrunden ved lukning'),
'el': ('Συνέχεια στο παρασκήνιο (system tray)',
       'Το κλείσιμο του παραθύρου δεν τερματίζει την εφαρμογή — συνεχίζει στο system tray, ώστε τα χρονοπλάνα και τα check-in να εκτελούνται αξιόπιστα. Τερματισμός μέσω του μενού του tray.',
       'Συνέχεια στο παρασκήνιο κατά το κλείσιμο'),
'es': ('Seguir en segundo plano (bandeja del sistema)',
       'Al cerrar la ventana la app no termina — sigue en la bandeja del sistema para que los horarios y check-ins se ejecuten con fiabilidad. Salir en cualquier momento desde el menú de la bandeja.',
       'Seguir en segundo plano al cerrar'),
'fi': ('Jatka taustalla (ilmoitusalue)',
       'Ikkunan sulkeminen ei sulje sovellusta — se jatkaa ilmoitusalueella, jotta aikataulut ja check-init toimivat luotettavasti. Lopeta milloin tahansa valikosta.',
       'Jatka taustalla suljettaessa'),
'fr': ("Continuer en arrière-plan (zone de notification)",
       "Fermer la fenêtre ne quitte pas l'application — elle continue dans la zone de notification pour que les planifications et check-ins se déroulent fiablement. Quitter à tout moment via le menu de la zone.",
       "Continuer en arrière-plan à la fermeture"),
'it': ('Continua in background (area di notifica)',
       "Chiudendo la finestra l'app non termina — continua nell'area di notifica così pianificazioni e check-in girano in modo affidabile. Esci in qualsiasi momento dal menu dell'area.",
       'Continua in background alla chiusura'),
'ja': ('Keep running in background (system tray)',
       'Closing the window does not quit the app — it keeps running in the system tray so schedules and check-ins run reliably. Quit anytime via the tray menu.',
       'Keep running in background when closed'),
'ko': ('백그라운드에서 계속 실행 (시스템 트레이)',
       '창을 닫아도 앱이 종료되지 않고 시스템 트레이에서 계속 실행됩니다 — 일정과 체크인이 안정적으로 실행됩니다. 트레이 메뉴에서 언제든 종료할 수 있습니다.',
       '닫아도 백그라운드에서 계속 실행'),
'nl': ('Op de achtergrond doorwerken (systeemvak)',
       "Het sluiten van het venster beëindigt de app niet — hij draait door in het systeemvak zodat schema's en check-ins betrouwbaar lopen. Altijd afsluiten via het systeemvakmenu.",
       'Bij sluiten op achtergrond doorwerken'),
'pl': ('Działaj w tle (zasobnik systemowy)',
       'Zamknięcie okna nie kończy aplikacji — działa dalej w zasobniku, dzięki czemu harmonogramy i check-iny wykonują się niezawodnie. Zakończ zawsze z menu zasobnika.',
       'Przy zamknięciu działaj w tle'),
'pt': ('Continuar em segundo plano (bandeja do sistema)',
       'Fechar a janela não encerra o app — ele continua na bandeja do sistema para que agendamentos e check-ins rodem com confiabilidade. Saia a qualquer momento pelo menu da bandeja.',
       'Continuar em segundo plano ao fechar'),
'ru': ('    ( )',
       '     —     ,    check-in  .       .',
       '     '),
'sk': ('Bežať na pozadí (systémová lišta)',
       'Zatvorenie okna aplikáciu neukončí — beží ďalej v systémovej lište, takže plány a check-iny spoľahlivo bežia. Ukončiť možno kedykoľvek cez menu lišty.',
       'Pri zatvorení bežať na pozadí'),
'sv': ('Fortsätt i bakgrunden (systemfältet)',
       'Att stänga fönstret avslutar inte appen — den fortsätter i systemfältet så att scheman och incheckningar körs tillförlitligt. Avsluta när som helst via fältets meny.',
       'Fortsätt i bakgrunden vid stängning'),
'tr': ('Arka planda çalışmaya devam et (sistem tepsisi)',
       'Pencereyi kapatmak uygulamayı sonlandırmaz — zamanlamalar ve check-inler güvenilir şekilde çalışsın diye sistem tepsisinde çalışmaya devam eder. Tepsi menüsünden istediğinizde çıkabilirsiniz.',
       'Kapatınca arka planda çalışmaya devam et'),
'uk': ('    ( )',
       '     —     ,    check-in  .  -   .',
       '     '),
'zh-CN': ('Keep running in background (system tray)',
       'Closing the window does not quit the app — it keeps running in the system tray so schedules and check-ins run reliably. Quit anytime via the tray menu.',
       'Keep running in background when closed'),
}

base = 'src/renderer/src/i18n/lang'
ok, fail = [], []
for lang, (title, subtitle, enable) in T.items():
    p = os.path.join(base, lang + '.ts')
    t = open(p, encoding='utf-8').read()
    quote = "'" if lang == 'de' else '"'

    def esc(s):
        if quote == '"':
            return s.replace('\\', '\\\\').replace('"', '\\"')
        return s.replace('\\', '\\\\').replace("'", "\\'")

    block = (f"  {quote}settings.tray.title{quote}: {quote}{esc(title)}{quote},\n"
             f"  {quote}settings.tray.subtitle{quote}: {quote}{esc(subtitle)}{quote},\n"
             f"  {quote}settings.tray.enable{quote}: {quote}{esc(enable)}{quote},\n")
    if 'settings.tray.title' in t:
        ok.append(lang + ' (schon da)')
        continue
    m = re.search(r'^([ \t]*["\']settings\.headless\.enable["\']:.*\n)', t, re.M)
    if not m:
        fail.append(lang + ' (anker fehlt)')
        continue
    t = t[:m.end(1)] + block + t[m.end(1):]
    open(p, 'w', encoding='utf-8').write(t)
    ok.append(lang)
print(f'{len(ok)} sprachen: {",".join(ok)}')
if fail:
    print('FEHLER:', fail)
