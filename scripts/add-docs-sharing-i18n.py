# Ergaenzt docs.sharing.* in de/en (docs.* ist nur dort Pflicht, Rest faellt auf en zurueck).
import io

TEXTS = {
'de': (
    'Abläufe und Formulare teilen (Export/Import)',
    'Seiten und Formulare lassen sich als portable Dateien (.multipublish.json) exportieren und weitergeben — über „Exportieren" in den Detailansichten und „Importieren" in den Übersichten. Der Export enthält nur die Beschreibung: URLs, Ablauf-Schritte und Formularfelder. NIEMALS enthalten sind Logins, Cookies, Browser-Profile, Einträge oder Verlauf — die Anmeldung erfolgt auf jedem Rechner einmal frisch im Browser. Feste Eingabewerte bleiben im Export zwar erhalten, aber die Export-Prüfung warnt sichtbar, wenn etwas nach Passwort oder Token aussieht; solche Werte solltest du vor dem Weitergeben entfernen. Beim Import werden alle IDs neu vergeben und Namenskonflikte mit dem Suffix „(importiert)" gelöst — es wird nie etwas Bestehendes überschrieben. Schritte verweisen namensbasiert auf Formularfelder, darum funktionieren importierte Abläufe sofort mit den eigenen Einträgen.',
),
'en': (
    'Sharing flows and forms (export/import)',
    'Sites and forms can be exported as portable files (.multipublish.json) and shared — via "Export" in the detail views and "Import" in the overviews. The export contains only the description: URLs, flow steps and form fields. It NEVER includes logins, cookies, browser profiles, entries or history — signing in happens once freshly in the browser on every machine. Fixed input values are kept in the export, but the export check visibly warns if something looks like a password or token; you should remove such values before sharing. On import all IDs are regenerated and name conflicts are resolved with the suffix "(importiert)" — nothing existing is ever overwritten. Steps reference form fields by name, so imported flows work right away with your own entries.',
),
}

def esc(s):
    return s.replace('\\', '\\\\').replace("'", "\\'")

for lang, (title, text) in TEXTS.items():
    p = f'src/renderer/src/i18n/lang/{lang}.ts'
    t = io.open(p, encoding='utf-8').read()
    if 'docs.sharing.title' in t:
        print(lang, 'schon da')
        continue
    block = f"  'docs.sharing.title': '{esc(title)}',\n  'docs.sharing.text': '{esc(text)}',\n"
    idx = t.rfind('} as const;')
    if idx < 0:
        print(lang, 'ANKER FEHLT')
        continue
    t = t[:idx] + block + t[idx:]
    io.open(p, 'w', encoding='utf-8').write(t)
    print(lang, 'ok')
