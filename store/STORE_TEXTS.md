# Карточка игры / Store listing (RU + EN)

Ограничения консоли Яндекс Игр (проверены по черновику формы): название ≤ 50, короткое описание ≤ 70,
SEO-описание 50–160, «Об игре» 100–1000, «Как играть» 100–1000, ключевые слова ≤ 100 (строчные, через запятую).
Длины ниже посчитаны `node scripts/check-store-texts.mjs`.

## RU

**Название:** Монетная фабрика: Idle Bounce

**Короткое описание:** Физическая idle-фабрика: монеты бьются о платформы и приносят доход

**SEO-описание:** Idle-игра с настоящей физикой: монеты падают, отскакивают от платформ и приносят доход. Объединяйте монеты, стройте фабрику и открывайте 8 локаций.

**Об игре:**
Монетная фабрика — расслабляющая idle-игра с настоящей физикой. Генератор выпускает монеты, они падают, вращаются, сталкиваются и отскакивают от платформ — и каждый удар приносит деньги. Покупайте новые монеты и платформы, объединяйте две одинаковые монеты в более ценную и превращайте медные кругляши в алмазные, плазменные, квантовые и даже монеты Бесконечности. Расставляйте и наклоняйте платформы, улучшайте их до пружинных, электрических, магнитных, золотых и квантовых. Пройдите путь от гаража до квантового реактора через 8 локаций и 24 уровня, выполняйте ежедневные задания, собирайте коллекцию из 15 монет и делайте престиж ради вечного бонуса. Фабрика работает даже без вас — до 8 часов офлайн-дохода.

**Как играть:**
Монеты автоматически падают из генератора и приносят деньги при каждом ударе о платформу. Кнопка «Монета» покупает монету, «Платформа» ставит ещё одну платформу, «Объединить» превращает две одинаковые монеты в монету следующего уровня, которая приносит в 3 раза больше. Нажмите на монету, чтобы объединить её с парой, или на генератор, чтобы выпустить монету без очереди. В режиме «Фабрика» перетаскивайте платформы, меняйте наклон и улучшайте их. Покупайте улучшения, переезжайте в новые локации, а после 15 уровня делайте престиж. На компьютере работают клавиши C, P, M, F и Esc.

**Ключевые слова:** idle, кликер, физика, монеты, фабрика, деньги, объединение, пиксель арт, симулятор, инкрементальная

## EN

**Title:** Coin Factory: Idle Bounce

**Short description:** A physics idle factory: coins bounce off platforms and make money

**SEO description:** An idle game with real physics: coins fall, bounce off platforms and earn money. Merge coins, build your factory and unlock 8 locations.

**About:**
Coin Factory is a relaxing idle game with real physics. The generator releases coins that fall, spin, collide and bounce off platforms — and every hit earns money. Buy new coins and platforms, merge two identical coins into a more valuable one and turn copper pennies into diamond, plasma, quantum and even Infinity coins. Place and tilt platforms and upgrade them to spring, electric, magnetic, golden and quantum ones. Travel from a garage to a quantum reactor through 8 locations and 24 levels, complete daily quests, collect all 15 coins and prestige for a permanent bonus. The factory keeps working while you are away — up to 8 hours of offline income.

**How to play:**
Coins drop from the generator automatically and earn money on every platform hit. “Coin” buys a coin, “Platform” installs another platform, “Merge” turns two identical coins into a next-tier coin that earns 3x more. Tap a coin to merge it with its pair or tap the generator to release a coin right away. In Factory mode drag platforms, change their tilt and upgrade them. Buy upgrades, move to new locations and prestige after level 15. On desktop use the C, P, M, F and Esc keys.

**Keywords:** idle, clicker, physics, coins, factory, money, merge, pixel art, simulator, incremental

## Категории / тэги
Категории: «Казуальные», «Кликеры / Idle» (или «Симуляторы»). Возраст: 0+.
Ориентация: портретная (мобильные), на ПК игровое поле по центру с боковыми панелями.

## Графика (папка `store/`)
| Файл | Размер | Назначение |
|---|---|---|
| `icon_512.png` | 512×512 | Иконка (обязательно) |
| `cover_800x470_ru.png`, `cover_800x470_en.png` | 800×470 | Обложка (обязательно) |
| `hero_1560x520_ru.png`, `hero_1560x520_en.png` | 1560×520 | Hero-обложка (необязательно) |
| `banner_1920x1080_ru.png`, `banner_1920x1080_en.png` | 1920×1080 | Рекламный баннер |
| `screenshots/mobile_{ru,en}_*.png` | 1080×1920 | 6 скриншотов реального геймплея на язык |
| `screenshots/desktop_{ru,en}_*.png` | 1920×1080 | 2 скриншота для ПК на язык |

Иконка и обложки собраны из игровых спрайтов (не из скриншотов), без скруглённых углов (правила 5.6 / 8.3.3).
Видео (горизонтальное 16:9, ≤28 с) обязательно для консоли — записывается вручную, см. YANDEX_PUBLISH.md.
