"""
Ergänzt die plattform-neutralen Autostart-Texte (Linux/XDG-Variante) in allen
20 Sprachen und aktualisiert den unavailable-Hinweis auf „Windows und Linux".

Die Windows-Texte (settings.autostart.title/enable/subtitle ohne Suffix)
bleiben unverändert — sie werden unter Windows weiterhin angezeigt.
"""
import re, os

# Pro Sprache: (title.generic, subtitle.generic, enable.generic, unavailable-neu)
T = {
'de': ('Beim Anmelden starten',
       'Dandelion beim Anmelden am System automatisch starten. Der Schalter zeigt den tatsächlichen Betriebssystem-Status.',
       'Beim Anmelden starten',
       'Nur unter Windows und Linux verfügbar. Auf dieser Plattform oder im Testbetrieb ist der Schalter deaktiviert.'),
'en': ('Start on login',
       'Start Dandelion automatically when signing in. The switch shows the actual operating system status.',
       'Start on login',
       'Only available on Windows and Linux. The switch is disabled on this platform or in test mode.'),
'es': ('Iniciar al iniciar sesión',
       'Iniciar Dandelion automáticamente al iniciar sesión en el sistema. El interruptor muestra el estado real del sistema operativo.',
       'Iniciar al iniciar sesión',
       'Disponible solo en Windows y Linux. El interruptor está desactivado en esta plataforma o en modo de prueba.'),
'fr': ('Démarrer à la connexion',
       "Démarrer Dandelion automatiquement lors de la connexion au système. Le commutateur affiche l'état réel du système d'exploitation.",
       'Démarrer à la connexion',
       'Disponible uniquement sous Windows et Linux. Le commutateur est désactivé sur cette plateforme ou en mode test.'),
'it': ("Avvia all'accesso",
       "Avvia Dandelion automaticamente all'accesso al sistema. L'interruttore mostra lo stato effettivo del sistema operativo.",
       "Avvia all'accesso",
       "Disponibile solo su Windows e Linux. L'interruttore è disattivato su questa piattaforma o in modalità test."),
'pt': ('Iniciar ao iniciar sessão',
       'Iniciar o Dandelion automaticamente ao iniciar sessão no sistema. O interruptor mostra o estado real do sistema operativo.',
       'Iniciar ao iniciar sessão',
       'Disponível apenas no Windows e Linux. O interruptor está desativado nesta plataforma ou em modo de teste.'),
'nl': ('Starten bij aanmelden',
       'Dandelion automatisch starten bij het aanmelden op het systeem. De schakelaar toont de werkelijke status van het besturingssysteem.',
       'Starten bij aanmelden',
       'Alleen beschikbaar op Windows en Linux. De schakelaar is uitgeschakeld op dit platform of in testmodus.'),
'pl': ('Uruchom przy logowaniu',
       'Uruchamiaj Dandelion automatycznie podczas logowania do systemu. Przełącznik pokazuje rzeczywisty stan systemu operacyjnego.',
       'Uruchom przy logowaniu',
       'Dostępne tylko w systemach Windows i Linux. Przełącznik jest wyłączony na tej platformie lub w trybie testowym.'),
'cs': ('Spustit při přihlášení',
       'Automaticky spouštět Dandelion při přihlášení k systému. Přepínač zobrazuje skutečný stav operačního systému.',
       'Spustit při přihlášení',
       'Dostupné pouze ve Windows a Linuxu. Přepínač je na této platformě nebo v testovacím režimu deaktivován.'),
'sk': ('Spustiť pri prihlásení',
       'Automaticky spúšťať Dandelion pri prihlásení do systému. Prepínač zobrazuje skutočný stav operačného systému.',
       'Spustiť pri prihlásení',
       'Dostupné len vo Windows a Linuxe. Prepínač je na tejto platforme alebo v testovacom režime deaktivovaný.'),
'tr': ('Oturum açıldığında başlat',
       "Sisteme oturum açıldığında Dandelion'u otomatik olarak başlatır. Anahtar, işletim sisteminin gerçek durumunu gösterir.",
       'Oturum açıldığında başlat',
       "Yalnızca Windows ve Linux'ta kullanılabilir. Anahtar bu platformda veya test modunda devre dışıdır."),
'ru': ('Запускать при входе',
       'Автоматически запускать Dandelion при входе в систему. Переключатель показывает реальное состояние операционной системы.',
       'Запускать при входе',
       'Доступно только в Windows и Linux. Переключатель отключён на этой платформе или в тестовом режиме.'),
'uk': ('Запускати під час входу',
       'Автоматично запускати Dandelion під час входу в систему. Перемикач показує реальний стан операційної системи.',
       'Запускати під час входу',
       'Доступно лише у Windows та Linux. Перемикач вимкнено на цій платформі або в тестовому режимі.'),
'zh-CN': ('登录时启动',
       '登录系统时自动启动 Dandelion。开关显示操作系统的实际状态。',
       '登录时启动',
       '仅在 Windows 和 Linux 上可用。在此平台或测试模式下开关被禁用。'),
'ja': ('ログイン時に起動',
       'システムへのログイン時に Dandelion を自動起動します。スイッチにはオペレーティングシステムの実際の状態が表示されます。',
       'ログイン時に起動',
       'Windows と Linux でのみ利用できます。このプラットフォームまたはテストモードではスイッチは無効です。'),
'ko': ('로그인 시 시작',
       '시스템 로그인 시 Dandelion을 자동으로 시작합니다. 스위치는 운영 체제의 실제 상태를 표시합니다.',
       '로그인 시 시작',
       'Windows 및 Linux에서만 사용할 수 있습니다. 이 플랫폼 또는 테스트 모드에서는 스위치가 비활성화됩니다.'),
'sv': ('Starta vid inloggning',
       'Starta Dandelion automatiskt vid inloggning på systemet. Reglaget visar operativsystemets faktiska status.',
       'Starta vid inloggning',
       'Endast tillgängligt på Windows och Linux. Reglaget är inaktiverat på den här plattformen eller i testläge.'),
'da': ('Start ved logon',
       'Start Dandelion automatisk ved logon på systemet. Kontakten viser operativsystemets faktiske status.',
       'Start ved logon',
       'Kun tilgængelig på Windows og Linux. Kontakten er deaktiveret på denne platform eller i testtilstand.'),
'fi': ('Käynnistä kirjautumisen yhteydessä',
       'Käynnistä Dandelion automaattisesti järjestelmään kirjauduttaessa. Kytkin näyttää käyttöjärjestelmän todellisen tilan.',
       'Käynnistä kirjautumisen yhteydessä',
       'Saatavilla vain Windowsissa ja Linuxissa. Kytkin on pois käytöstä tällä alustalla tai testitilassa.'),
'el': ('Εκκίνηση κατά τη σύνδεση',
       'Αυτόματη εκκίνηση του Dandelion κατά τη σύνδεση στο σύστημα. Ο διακόπτης δείχνει την πραγματική κατάσταση του λειτουργικού συστήματος.',
       'Εκκίνηση κατά τη σύνδεση',
       'Διαθέσιμο μόνο σε Windows και Linux. Ο διακόπτης είναι απενεργοποιημένος σε αυτή την πλατφόρμα ή σε δοκιμαστική λειτουργία.'),
}

base = 'src/renderer/src/i18n/lang'
ok, fail = [], []
for lang, (title, subtitle, enable, unavailable) in T.items():
    p = os.path.join(base, lang + '.ts')
    t = open(p, encoding='utf-8').read()

    def esc(s):
        return s.replace('\\', '\\\\').replace('"', '\\"')

    # 1. unavailable-Hinweis aktualisieren (Windows -> Windows und Linux)
    new_unavailable = f'  "settings.autostart.unavailable": "{esc(unavailable)}",'
    m = re.search(r'^[ \t]*"settings\.autostart\.unavailable":.*\n', t, re.M)
    if not m:
        fail.append(lang + ' (unavailable-zeile fehlt)')
        continue
    t = t[:m.start()] + new_unavailable + '\n' + t[m.end():]

    # 2. generische Variante hinter der unavailable-Zeile einfügen
    already = '"settings.autostart.title.generic"' in t
    if not already:
        block = (f'  "settings.autostart.title.generic": "{esc(title)}",\n'
                 f'  "settings.autostart.subtitle.generic": "{esc(subtitle)}",\n'
                 f'  "settings.autostart.enable.generic": "{esc(enable)}",\n')
        m2 = re.search(r'^[ \t]*"settings\.autostart\.unavailable":.*\n', t, re.M)
        t = t[:m2.end()] + block + t[m2.end():]
    open(p, 'w', encoding='utf-8').write(t)
    ok.append(lang + (' (schon da)' if already else ''))
print(f'{len(ok)} sprachen: {",".join(ok)}')
if fail:
    print('FEHLER:', fail)
