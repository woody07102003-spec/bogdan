# Публикация bogdan

Игра: **https://woody07102003-spec.github.io/bogdan/**

| | |
|---|---|
| Репозиторий | `woody07102003-spec/bogdan` (public) |
| Хостинг | GitHub Pages, workflow `.github/workflows/pages.yml` (`build_type=workflow`) |
| Ветка | `main`, статика в корне, `.nojekyll` есть |
| Кеш | `sw.js` версия `bogdan-v8`, network-first `cache: 'reload'`; при изменении файлов поднимать `VERSION` |

## Как выкатить изменение

```bash
git add -A && git commit -m 'type(scope): ...' && git push origin main
HTTPS_PROXY=http://127.0.0.1:8118 gh run list --repo woody07102003-spec/bogdan --limit 1
HTTPS_PROXY=http://127.0.0.1:8118 gh run watch <id> --repo woody07102003-spec/bogdan --exit-status
curl -sS -x http://127.0.0.1:8118 -o /dev/null -w '%{http_code}\n' https://woody07102003-spec.github.io/bogdan/
```

После деплоя проверять, что отдаётся именно новый код: `curl -s …/src/main.js | grep -c 'символ'`.
Pages кеширует на 10 минут (`max-age=600`), SW сбрасывает HTTP-кеш через `cache: 'reload'`.
На телефоне при залипании: Safari → Настройки → Safari → Дополнения → Данные сайтов →
удалить `*.github.io`, либо подождать 10 минут; иконку «На дом» пересоздать.

## Установка на iPhone

Safari → `https://woody07102003-spec.github.io/bogdan/` → «Поделиться» → «На экран „Домой“».
В in-app браузере Telegram пункта «На экран „Домой“» нет — открывать в Safari.

## Проверено

- 2026-12-20 (quality-pass): `node tools/test_core.js` — 52/52; `node tools/web_check.mjs` — 28/28
  (390×844, DPR 2, 0 ошибок консоли, синтетический `resize` не ломает отрисовку, поимка показывает
  «Попалась, грязнулька!», комбо и бонус очков, облачко не перекрывает девушку, цифры карточки
  совпадают с реальными, «Новый рекорд!» и «Поделиться» на месте, рекорд виден на старте после reload).
- Live: `index.html` 200, `assets/bogdan-photo.png` 200, `src/core.js` 200, `sw.js` содержит `bogdan-v3`,
  в `src/main.js` есть `buildBackground` и `placeBubble` (последний коммит).
- 2026-12-20 (вечер: мир ×1.6 + камера, ноги Богдана, девушка по референсу): `node tools/test_core.js` — 58/58,
  `node tools/web_check.mjs` — 30/30 (добавлены проверки «мир больше экрана», «камера едет за девушкой»).
- 2026-12-20 (P0, ночной неон): `node tools/test_core.js` — 58/58; `node tools/web_check.mjs` — 30/30;
  добавлен `src/audio.js` (в PRECACHE).
- 2026-12-20 (P0-ост: цветовой код, Богдан без каймы-блума, бег девушки, угроза/HUD/старт): test_core 58/58, web_check 30/30.
