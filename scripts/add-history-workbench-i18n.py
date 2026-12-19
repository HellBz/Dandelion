# Fuegt die Kurztexte fuer die erweiterte Verlauf-Ansicht
# (Mehrfachauswahl und Bulk-Loeschen) in alle 20 Sprachdateien ein.
import json
import os

KEYS = [
    'history.select.allVisible',
    'history.select.run',
    'history.deleteSelected.title',
    'confirm.deleteRuns',
    'errors.runsDelete',
]

T = {
    'de': (
        'Alle sichtbaren Läufe auswählen',
        'Lauf „{title}“ auswählen',
        'Ausgewählte Läufe löschen',
        'Möchtest du die Auswahl ({count}) wirklich löschen? Die Logs und erfassten Ergebnisse gehen verloren.',
        'Auswahl konnte nicht vollständig gelöscht werden: {error}',
    ),
    'en': (
        'Select all visible runs',
        'Select run “{title}”',
        'Delete selected runs',
        'Do you really want to delete the selection ({count})? The logs and captured results will be lost.',
        'The selection could not be deleted completely: {error}',
    ),
    'es': (
        'Seleccionar todas las ejecuciones visibles',
        'Seleccionar la ejecución «{title}»',
        'Eliminar ejecuciones seleccionadas',
        '¿Realmente quieres eliminar la selección ({count})? Los registros y los resultados capturados se perderán.',
        'No se pudo eliminar completamente la selección: {error}',
    ),
    'fr': (
        'Sélectionner toutes les exécutions visibles',
        'Sélectionner l’exécution «{title}»',
        'Supprimer les exécutions sélectionnées',
        'Voulez-vous vraiment supprimer la sélection ({count}) ? Les journaux et les résultats capturés seront perdus.',
        'La sélection n’a pas pu être entièrement supprimée : {error}',
    ),
    'it': (
        'Seleziona tutte le esecuzioni visibili',
        'Seleziona l’esecuzione «{title}»',
        'Elimina le esecuzioni selezionate',
        'Vuoi davvero eliminare la selezione ({count})? I log e i risultati acquisiti andranno persi.',
        'Impossibile eliminare completamente la selezione: {error}',
    ),
    'pt': (
        'Selecionar todas as execuções visíveis',
        'Selecionar a execução «{title}»',
        'Eliminar execuções selecionadas',
        'Queres mesmo eliminar a seleção ({count})? Os registos e os resultados capturados perder-se-ão.',
        'Não foi possível eliminar completamente a seleção: {error}',
    ),
    'nl': (
        'Alle zichtbare runs selecteren',
        'Run „{title}“ selecteren',
        'Geselecteerde runs verwijderen',
        'Wil je de selectie ({count}) echt verwijderen? De logboeken en vastgelegde resultaten gaan verloren.',
        'De selectie kon niet volledig worden verwijderd: {error}',
    ),
    'pl': (
        'Zaznacz wszystkie widoczne przebiegi',
        'Zaznacz przebieg „{title}”',
        'Usuń zaznaczone przebiegi',
        'Czy na pewno usunąć zaznaczenie ({count})? Dzienniki i zebrane wyniki zostaną utracone.',
        'Nie można w pełni usunąć zaznaczenia: {error}',
    ),
    'cs': (
        'Vybrat všechny viditelné běhy',
        'Vybrat běh „{title}“',
        'Smazat vybrané běhy',
        'Opravdu chcete smazat výběr ({count})? Protokoly a zachycené výsledky budou ztraceny.',
        'Výběr se nepodařilo zcela smazat: {error}',
    ),
    'sk': (
        'Vybrať všetky viditeľné behy',
        'Vybrať beh „{title}“',
        'Odstrániť vybrané behy',
        'Naozaj chcete odstrániť výber ({count})? Protokoly a zaznamenané výsledky sa stratia.',
        'Výber sa nepodarilo úplne odstrániť: {error}',
    ),
    'tr': (
        'Görünen tüm çalıştırmaları seç',
        '“{title}” çalıştırmasını seç',
        'Seçili çalıştırmaları sil',
        'Seçimi ({count}) gerçekten silmek istiyor musunuz? Günlükler ve yakalanan sonuçlar kaybolur.',
        'Seçim tamamen silinemedi: {error}',
    ),
    'ru': (
        'Выбрать все видимые запуски',
        'Выбрать запуск «{title}»',
        'Удалить выбранные запуски',
        'Действительно удалить выбранное ({count})? Журналы и собранные результаты будут потеряны.',
        'Не удалось полностью удалить выбранное: {error}',
    ),
    'uk': (
        'Вибрати всі видимі запуски',
        'Вибрати запуск «{title}»',
        'Видалити вибрані запуски',
        'Справді видалити вибране ({count})? Журнали й зібрані результати буде втрачено.',
        'Не вдалося повністю видалити вибране: {error}',
    ),
    'zh-CN': (
        '选择所有可见的运行',
        '选择运行“{title}”',
        '删除所选运行',
        '确定要删除所选内容（{count}）吗？日志和捕获的结果将丢失。',
        '无法完全删除所选内容：{error}',
    ),
    'ja': (
        '表示されている実行をすべて選択',
        '実行「{title}」を選択',
        '選択した実行を削除',
        '選択項目（{count}）を本当に削除しますか？ログと取得済みの結果は失われます。',
        '選択項目を完全に削除できませんでした: {error}',
    ),
    'ko': (
        '보이는 모든 실행 선택',
        '실행 “{title}” 선택',
        '선택한 실행 삭제',
        '선택 항목({count})을 정말 삭제하시겠습니까? 로그와 캡처된 결과가 사라집니다.',
        '선택 항목을 모두 삭제할 수 없습니다: {error}',
    ),
    'sv': (
        'Markera alla synliga körningar',
        'Markera körningen ”{title}”',
        'Ta bort markerade körningar',
        'Vill du verkligen ta bort markeringen ({count})? Loggarna och insamlade resultat går förlorade.',
        'Markeringen kunde inte tas bort helt: {error}',
    ),
    'da': (
        'Vælg alle synlige kørsler',
        'Vælg kørslen ”{title}”',
        'Slet valgte kørsler',
        'Vil du virkelig slette markeringen ({count})? Loggene og de registrerede resultater går tabt.',
        'Markeringen kunne ikke slettes helt: {error}',
    ),
    'fi': (
        'Valitse kaikki näkyvät ajot',
        'Valitse ajo ”{title}”',
        'Poista valitut ajot',
        'Haluatko varmasti poistaa valinnan ({count})? Lokit ja kerätyt tulokset menetetään.',
        'Valintaa ei voitu poistaa kokonaan: {error}',
    ),
    'el': (
        'Επιλογή όλων των ορατών εκτελέσεων',
        'Επιλογή της εκτέλεσης «{title}»',
        'Διαγραφή επιλεγμένων εκτελέσεων',
        'Θέλετε πραγματικά να διαγράψετε την επιλογή ({count}); Τα αρχεία καταγραφής και τα καταγεγραμμένα αποτελέσματα θα χαθούν.',
        'Η επιλογή δεν ήταν δυνατό να διαγραφεί πλήρως: {error}',
    ),
}

base = 'src/renderer/src/i18n/lang'
ok, fail = [], []

for lang, values in T.items():
    assert len(values) == len(KEYS), f'{lang}: {len(values)} Werte fuer {len(KEYS)} Keys'
    p = os.path.join(base, lang + '.ts')
    text = open(p, encoding='utf-8').read()
    if 'history.select.allVisible' in text:
        ok.append(lang + ' (schon da)')
        continue
    block = ''.join(
        f'  {json.dumps(key, ensure_ascii=False)}: {json.dumps(value, ensure_ascii=False)},\n'
        for key, value in zip(KEYS, values)
    )
    anchor = '} as const;'
    idx = text.rfind(anchor)
    if idx < 0:
        fail.append(lang + ' (Anker fehlt)')
        continue
    text = text[:idx] + block + text[idx:]
    open(p, 'w', encoding='utf-8').write(text)
    ok.append(lang)

print(f'{len(ok)} Sprachen: {", ".join(ok)}')
if fail:
    print('FEHLER:', fail)
    raise SystemExit(1)
