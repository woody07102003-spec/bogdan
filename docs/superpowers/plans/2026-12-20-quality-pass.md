# Quality pass «Не догонишь, Богдан!» — план

> **For agentic workers:** исполнять по задачам сверху вниз, после каждой — `node tools/test_core.js && node tools/web_check.mjs`.

**Goal:** поднять качество игры (девушка, Богдан, поле, геймплей, карточка поимки), не ломая жанр, правила и вес статики.

**Architecture:** всё остаётся Canvas 2D + статика: симуляция в `src/core.js` (UMD, без DOM), девушка в `src/girl.js` (вектор + пружина), сцена/ввод/оверлеи в `src/main.js`, стили в `assets/style.css`.

**Tech Stack:** vanilla JS (ES5-совместимый), Canvas 2D, CSS, node + playwright-core для проверок.

**Spec:** ТЗ от SallyFace (промт сессии) + AGENTS.md / README.md / phone-web-game/references/pursuit-games.md.

## Global Constraints

- Без фреймворков/CDN/npm-сборки/Blender/3D/атласов — только статика.
- Фото Богдана не перерисовывать и не зеркалить; фраза «Попалась, грязнулька!» и `CATCH_LINE` не меняются.
- Грудь: пружина `updateRig`, радиус ~6.5, колебание симметричное (min < −0.5, max > 2.5).
- После правок оба теста зелёные; новые механики — новыми проверками в `tools/test_core.js` / `tools/web_check.mjs`.
- Каждый деплой: VERSION в `sw.js` вверх, commit `type(scope): ...`, push, `gh run watch`, curl + grep символа.

## Review Focus

- Комбо не должно ломать первый подбор (множитель 1 при combo=1) и не должно начисляться после окна.
- Облачко Богдана не перекрывает девушку ни при каком взаимном положении (в т.ч. когда он ближе/ниже неё).
- Новые украшения не ломают баланс бота (avg 15..120 s, min > 8 s).
- Карточка поимки: цифры после анимации равны реальным значениям (web_check читает textContent).
- Поле читаемо на 390 px и не шумит (низкие альфы декора).

---

### Task 1: Девушка — живой бег, лицо, поза покоя, пружина

**Files:**
- Modify: `src/girl.js`
- Test: `tools/test_core.js` (секция rig), `tools/girl_preview.html` (визуальная витрина)

**Interfaces:**
- Produces: `GirlDraw.updateRig(rig, dt, moving, runT, vx)`, `GirlDraw.drawGirl(ctx, x, y, s, look)`, `GirlDraw.createRig()`, `GirlDraw.RUN_HZ`, `GirlDraw.A_BOB` — сигнатуры не меняются.

- [ ] **Step 1:** В `tools/test_core.js` добавить проверки пружины: 6 с бега, `min(jy) < -0.5 && max(jy) > 2.5`, ограничение |jy| ≤ 9.
- [ ] **Step 2:** Переписать отрисовку в `src/girl.js`: бег с коленом и стопой, махи рук с согнутым локтем, волосы/хвост/подол с фазой, наклон по скорости, лицо (очки-кошачий глаз, блик, румянец, нос, губы), поза покоя (перенос веса, дыхание, наклон головы). Грудь — те же эллипсы r≈6.4–6.6 с тенью, пружина симметричнее.
- [ ] **Step 3:** Проверить `tools/girl_preview.html` скриншотом + `node tools/test_core.js`.

### Task 2: Поле — уютнее и глубже

**Files:**
- Modify: `src/main.js` (`drawBackground`, `drawObstacles`)

- [ ] **Step 1:** Тёплый газон/площадь с извилистой дорожкой (детерминированно от W/H), травой-пучками, мелкими цветами, мягкими тенями; виньетка и свет сохраняются.
- [ ] **Step 2:** Клумбы/колонны: земляной бортик, листва, цветы, объём и тени; мягче и глубже, без шума.
- [ ] **Step 3:** Скриншот 390×844 + `vision_analyze`, `node tools/web_check.mjs`.

### Task 3: Богдан — бег-подпрыгивание и облачко мимо девушки

**Files:**
- Modify: `src/main.js` (`drawBogdan`, `drawBubble`, цикл кадра, `resetGame`, `__state`)

**Interfaces:**
- Produces: `__state().bubble` = `{x,y,w,h}|null`, `__state().combo`, `__state().comboBest`.

- [ ] **Step 1:** Фаза бега Богдана копится по dt и ускоряется от скорости и близости к девушке; подпрыгивание/наклон/сквош, тень уменьшается в прыжке.
- [ ] **Step 2:** `drawBubble` подбирает позицию (сверху → снизу → справа → слева), не пересекая прямоугольник девушки и не вылезая за экран; возвращает/пишет `bubbleRect` для проверки.
- [ ] **Step 3:** В `tools/web_check.mjs` проверка: при сближении и крике облачко не пересекает девушку.

### Task 4: Геймплей — новые украшения и комбо

**Files:**
- Modify: `src/core.js`, `src/main.js`, `index.html`, `assets/style.css`
- Test: `tools/test_core.js`, `tools/web_check.mjs`

**Interfaces:**
- `ITEMS`: `ring 10, earring 15, bracelet 20, necklace 25, diamond 40, crown 60`; `ITEM_WEIGHTS` суммируются в 1.
- `K.COMBO_WINDOW = 3.0`, `K.COMBO_BONUS = 0.1`, `K.COMBO_MAX = 5`.
- `sim.combo`, `sim.comboBest`, `sim.comboT`; событие `collect` несёт `combo`, `gain`, `bonus`.
- `sim.score += gain`.

- [ ] **Step 1:** Тесты в `tools/test_core.js`: новые виды/значения/веса; комбо 2 подряд даёт ×1.1; окно сбрасывает комбо; бот-баланс в прежних рамках.
- [ ] **Step 2:** Реализовать в `src/core.js`, отрисовать `bracelet`/`crown` в `src/main.js`, HUD-пилюля комбо в `index.html`/`style.css`/`main.js`.
- [ ] **Step 3:** `web_check`: два быстрых подбора → `sim.combo >= 2`, пилюля видна, очки с бонусом.

### Task 5: Карточка поимки, рекорды, «Поделиться»

**Files:**
- Modify: `index.html`, `assets/style.css`, `src/main.js`, `src/core.js` (если нужно для текста)

- [ ] **Step 1:** Рекорды: `bogdan-best` (время) и `bogdan-best-score` (очки); на старте показывать личный рекорд; на карточке — «Новый рекорд!» бейджем и прошлый рекорд.
- [ ] **Step 2:** Анимация карточки: фото/заголовок/статы появляются по очереди, цифры считаются до финала, у «Нового рекорда!» пульс/блик.
- [ ] **Step 3:** «Поделиться» всегда доступна: `navigator.share`, иначе копирование в буфер с фидбеком; текст с временем, числом, суммой и комбо.
- [ ] **Step 4:** `web_check`: «Новый рекорд!» показывается, цифры равны `__state()`, кнопка «Поделиться» видна.

### Task 6: Документы, деплой, отчёт

- [ ] Обновить `README.md`, `PUBLISH.md`, `AGENTS.md` (журнал), создать `docs/REPORT.md`.
- [ ] `sw.js` → `bogdan-v3`, коммит, push, `gh run watch`, curl + grep символа из коммита.
