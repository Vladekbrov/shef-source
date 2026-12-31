# Shef Source — источник твиков для jinsb

Готовый источник для приложения [jinsb](https://github.com/34306/jinsb) (iOS 27.0–27.2.1).

**Адрес для вкладки Sources в jinsb:** https://vladekbrov.github.io/shef-source/repo.json

## Твики

| твик | что делает | настройки |
|---|---|---|
| NoBadges | скрывает красные бейджи с числами на иконках домашнего экрана | прозрачность бейджа 0–100 % (0 — скрыть, 100 — как обычно) |

## Как это устроено

- `repo.json` — индекс источника, его читает jinsb.
- `packages/<id>-<версия>.json` — сам твик: описание, настройки и встроенный скрипт `script`.
- `tweaks/NoBadges/` — исходники для правки: `package.json` и `tweak.js`.

## Правка и публикация

1. Меняете `tweaks/<Имя>/tweak.js` или `package.json`.
2. Пересобираете исходником репозитория jinsb:

       python3 tools/make_source.py <папка с source.json и tweaks/> -o out

3. Содержимое `out/` кладёте в корень этого репозитория (ветка `main`), GitHub Pages обновится сам за минуту-две.
