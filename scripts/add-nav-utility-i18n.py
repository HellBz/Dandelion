# Fuegt die Nav-Utility-Texte (Sprach-Schnellwechsler + Theme-Tooltip im Nav-Fuss)
# in alle 20 Sprachdateien ein. Kurze Texte — alle Sprachen vollstaendig uebersetzt.
import os

KEYS = [
    'nav.utility.language',
    'nav.utility.themeMode',
]

T = {
    'de': (
        'Sprache wechseln',
        'Erscheinungsbild: {mode}',
    ),
    'en': (
        'Change language',
        'Theme: {mode}',
    ),
    'es': (
        'Cambiar idioma',
        'Tema: {mode}',
    ),
    'fr': (
        'Changer de langue',
        'Thème : {mode}',
    ),
    'it': (
        'Cambia lingua',
        'Tema: {mode}',
    ),
    'pt': (
        'Mudar idioma',
        'Tema: {mode}',
    ),
    'nl': (
        'Taal wijzigen',
        'Thema: {mode}',
    ),
    'pl': (
        'Zmień język',
        'Motyw: {mode}',
    ),
    'cs': (
        'Změnit jazyk',
        'Motiv: {mode}',
    ),
    'sk': (
        'Zmeniť jazyk',
        'Motív: {mode}',
    ),
    'tr': (
        'Dili değiştir',
        'Tema: {mode}',
    ),
    'ru': (
        'Сменить язык',
        'Тема: {mode}',
    ),
    'uk': (
        'Змінити мову',
        'Тема: {mode}',
    ),
    'zh-CN': (
        '更改语言',
        '主题：{mode}',
    ),
    'ja': (
        '言語を変更',
        'テーマ：{mode}',
    ),
    'ko': (
        '언어 변경',
        '테마: {mode}',
    ),
    'sv': (
        'Byt språk',
        'Tema: {mode}',
    ),
    'da': (
        'Skift sprog',
        'Tema: {mode}',
    ),
    'fi': (
        'Vaihda kieltä',
        'Teema: {mode}',
    ),
    'el': (
        'Αλλαγή γλώσσας',
        'Θέμα: {mode}',
    ),
}

base = 'src/renderer/src/i18n/lang'
ok, fail = [], []


def esc(s):
    return s.replace('\\', '\\\\').replace('"', '\\"')


for lang, values in T.items():
    assert len(values) == len(KEYS), f'{lang}: {len(values)} Werte fuer {len(KEYS)} Keys'
    p = os.path.join(base, lang + '.ts')
    t = open(p, encoding='utf-8').read()
    if 'nav.utility.language' in t:
        ok.append(lang + ' (schon da)')
        continue
    lines = []
    for key, value in zip(KEYS, values):
        lines.append(f'  "{key}": "{esc(value)}",')
    block = '\n'.join(lines) + '\n'
    anchor = '} as const;'
    idx = t.rfind(anchor)
    if idx < 0:
        fail.append(lang + ' (anker fehlt)')
        continue
    t = t[:idx] + block + t[idx:]
    open(p, 'w', encoding='utf-8').write(t)
    ok.append(lang)
print(f'{len(ok)} sprachen: {",".join(ok)}')
if fail:
    print('FEHLER:', fail)
