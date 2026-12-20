# REPORT — quality-pass «Не догонишь, Богдан!» (2026-12-20)

Живая ссылка: https://woody07102003-spec.github.io/bogdan/

## Что сделано (5 направлений)

1. **Девушка (`src/girl.js`)** — переписана отрисовка: живой бег (колено + стопа с подъёмом и поворотом,
   мах рук с согнутым локтем, скрутка корпуса, кивок головы), волосы/хвост/подол с фазой и отставанием,
   наклон по скорости, лицо (очки-«кошачий глаз» с бликами, румянец, носик, губы с бликом, серьги),
   поза покоя — рука на бедре + перенос веса + дыхание. Грудь — пружина `updateRig`: цель центрирована,
   толчок 95 на шаг, K 330 / C 8.0, r ≈ 6.4–6.6, в покое затухает. Размах: **min −2.11, max +3.91**
   (проверки: min < −0.5, max > 2.5, |jy| ≤ 9, покой < 1.2). Витрина `tools/girl_preview.html` обновлена
   (6 фаз бега + 2 кадра покоя, пружина прогрета 3 с).
2. **Поле (`src/main.js`)** — тёплый парк: мягкие лужайки, две пересекающиеся гравийные дорожки с «шагами»,
   трава-пучки и ромашки с низкой альфой, лепестки, свет и виньетка; клумбы (каменный бортик → земля →
   листва → цветы с тенями) и колонны (фаска, золотая серединка, блик). Фон статичный и кэшируется в
   offscreen-канвас (`buildBackground`), пересобирается на `resize` — иначе в headless падал FPS.
3. **Богдан (`src/main.js`)** — бег-подпрыгивание (фаза копится по dt, частота и амплитуда растут от
   скорости и близости к девушке, тень в прыжке сжимается), фото-вырезка не зеркалится и не меняется.
   Облачко с фразой подбирает позицию (сверху → снизу → справа → слева) и не перекрывает девушку;
   `__state().bubble` отдаёт прямоугольник для теста.
4. **Геймплей (`src/core.js`, `src/main.js`, CSS/HTML)** — новые украшения: **браслет 20** (цепочка с
   бусинами и сердечком) и **корона 60** (золото, жемчужины, рубин); веса спавна 0.34/0.25/0.15/0.14/
   0.085/0.035 (сумма 1). **Комбо** за подборы подряд: окно 3 с, +10% за шаг, потолок ×1.5, первый подбор ×1;
   пилюля «×N комбо» в HUD, всплывашки `+gain ×N`, `comboBest` в карточке. Баланс бота не изменился
   (avg 24.0 с, разброс 12.1–34.6 с, 3–23 украшений), очки выросли (например, 280 → 428).
5. **Карточка поимки, рекорды, «Поделиться»** — анимация фото/заголовка/статов, цифры «набегают» до
   реальных значений (с fallback-таймером), бейдж «НОВЫЙ РЕКОРД!» с пульсом и «было 0:24», строка
   «Новый рекорд по очкам / лучшее комбо ×N», личный рекорд на стартовом экране (`bogdan-best`,
   `bogdan-best-score`). «Поделиться» показывается всегда: `navigator.share`, иначе буфер обмена с
   подтверждением «Скопировано ✓». Фраза «Попалась, грязнулька!» и фото не тронуты.

## Тесты (свежий прогон)

```
$ node tools/test_core.js
  bot times: 34.6, 12.1, 19.5, 26.7, 21.2, 30.0 s | avg 24.0 | items 23,3,8,19,11,17 | score 428,62,157,489,312,412
==== 52 passed, 0 failed ====

$ node tools/web_check.mjs
PASS start screen shown
PASS photo sprite loaded
PASS viewport 390x844
PASS start button starts the run
PASS joystick drag moves the girl
PASS girl run cycle is active
PASS bust jiggle spring is alive
PASS chaser starts moving after grace
PASS pointerup stops the girl input
PASS jewelry pickup increments count
PASS jewelry pickup adds value (combo-aware)
PASS quick second pickup raises combo
PASS combo adds bonus score
PASS combo pill lights up in HUD
PASS shout bubble is drawn
PASS bubble does not cover the girl
PASS caught by Bogdan
PASS catch line is «Попалась, грязнулька!»
PASS caught card shows stats
PASS card numbers settled to real stats
PASS new record badge is shown
PASS share button is available
PASS «Ещё раз» restarts clean
PASS combo resets on restart
PASS after resize world is still drawn
PASS no in-page error overlay
PASS start screen shows personal record
PASS no console/page errors

==== 28 passed, 0 failed ====
```

Новые проверки: пружина груди (4), украшения (4), комбо (6) — в `tools/test_core.js`; комбо в игре/HUD,
облачко мимо девушки, финальные цифры карточки, «Новый рекорд!», «Поделиться», рекорд на старте,
сброс комбо — в `tools/web_check.mjs`.

Визуально проверено скриншотами 390×844 (старт, бег, поимка, поле с короной/браслетом/облачком/комбо):
девушка читается, поле спокойное, карточка аккуратная.

## Live-проверка (деплой `a2858be`)

- GitHub Actions run `50646908866` — `completed success` (Deploy to GitHub Pages).
- HTTP (через прокси, `Cache-Control: no-cache`): `/` 200, `/index.html` 200, `/sw.js` 200,
  `/src/core.js` 200, `/src/girl.js` 200, `/src/main.js` 200, `/assets/style.css` 200,
  `/assets/bogdan-photo.png` 200, `/assets/bogdan-club.jpg` 200.
- Символы последнего коммита в live-файлах: `sw.js` — `bogdan-v3` (1); `src/main.js` —
  `buildBackground` (2), `placeBubble` (2); `src/core.js` — `COMBO_WINDOW` (3), `crown` (1);
  `src/girl.js` — `headOffx` (53); `index.html` — `id="combo"` (1).

## Журнал решений

- `AGENTS.md` обновить не удалось: защищённый файл инструкций агента, запрос на запись истёк без ответа
  (по правилу скилла не ретраили). Решения продублированы в `README.md` (статус/механика) и здесь.
- Фон поля вынесен в offscreen-кэш (`buildBackground`, сброс в `resize`): без кэша 4 полноэкранных
  градиента + 58 обводок дорожек на кадр роняли FPS в headless (таймеры не успевали за wall-clock).
- Пружина груди: при `moving=false` цель теперь ~0 (раньше была −4.4 и грудь «втягивалась» в покое).

## Что осталось

- Проверить на реальном iPhone (Safari): плавность поля, вид девушки в движении, установка на экран «Домой».
- При желании: звук подбора/поимки (WebAudio, без файлов) — не делали, чтобы не менять вес и не рисковать iOS.
