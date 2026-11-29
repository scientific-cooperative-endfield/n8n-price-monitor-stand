# Моніторинг цін E-Commerce у n8n + локальний хаос-стенд

Локальний стенд у Docker (`mock-shop` + `n8n`) та стійкий пайплайн автоматизації моніторингу цін із керуванням через Telegram-бота та **LLM-фоллбеком (OpenRouter)** на випадок зміни верстки сайту.

![Схема воркфлоу Price Monitor у n8n](docs/n8n-workflow.png)

## Основні можливості

- **Локальний тестовий магазин (`mock-shop`)** на чистому Node.js (`node:22-alpine`, без зовнішніх залежностей):
  - каталог із 6 товарів агротехніки та запчастин (`dtz-5244`, `dtz-404`, `filter-oil-01`, `hydraulics-pump-7`, `plow-3x35`, `battery-190ah`);
  - ручна та автоматична мутація цін і наявності (`POST /mutate`, `POST /reset`, `AUTO_MUTATE_SEC`);
  - 5 режимів хаос-тестування (`default`, `dirty`, `broken_css`, `error`, `chaos`).
- **Стійкий моніторинг у n8n (`Price Monitor`)**:
  - запуск за розкладом (щохвилини), через webhook або вручну;
  - захист від падінь при `503`/`403` і таймаутах (ретраї, `Continue On Error`, збереження останньої валідної ціни, алерт про збій та повідомлення про відновлення);
  - нормалізація «брудних» цін (`"від 14 500,50 грн."`, `"14 500 UAH"`, `"Ціна: 14500₴"`, `"Немає в наявності"`);
  - трирівневий парсинг: **CSS-селектор (`.price`) → OpenRouter LLM (`openrouter/free`) → резервний текстовий парсер**.
- **Інтерактивне керування через Telegram-бота (`Telegram Bot Controller`)**:
  - працює локально без публічного HTTPS (через polling `getUpdates`);
  - вибір конкретних товарів для відстеження кнопками;
  - налаштування правил сповіщень (будь-яка зміна, тільки зниження, від ±5%, від ±10%, зміна наявності, алерти про помилки сайту);
  - перемикання режимів хаосу, ручна перевірка та мутація цін прямо з Telegram.

<p align="center">
  <img src="docs/telegram-bot.png" alt="Інтерфейс Telegram-бота для моніторингу цін" width="480" />
</p>

## Структура проєкту

```text
.
├── docker-compose.yml              # Інфраструктура: mock-shop + n8n у мережі lab-net
├── .env.example                    # Шаблон змінних середовища (без секретів)
├── seed_state.csv                  # Початковий стан каталогу (6 товарів)
├── mock-shop/
│   ├── Dockerfile                  # Мінімальний образ на node:22-alpine
│   └── server.js                   # Веб-сервер магазину, API та хаос-режими
├── n8n/
│   ├── deploy.mjs                  # Скрипт автоматичного деплою та активації воркфлоу через n8n API
│   ├── price-monitor.workflow.json # Експорт воркфлоу моніторингу цін
│   └── telegram-bot.workflow.json  # Експорт воркфлоу Telegram-бота
└── docs/
    ├── n8n-workflow.png            # Скріншот пайплайна в n8n
    └── telegram-bot.png            # Скріншот меню та сповіщень у Telegram
```

## Швидкий старт

### 1. Налаштуйте `.env`

Скопіюйте шаблон і заповніть власні ключі:

```bash
cp .env.example .env
```

Змінні в `.env`:
- `N8N_API_KEY` — ключ REST API n8n (див. крок 3);
- `TELEGRAM_BOT_TOKEN` — токен бота від `@BotFather`;
- `TELEGRAM_CHAT_ID` — ваш Telegram `chat_id`;
- `OPENROUTER_API_KEY` — ключ [OpenRouter](https://openrouter.ai/) для LLM-фоллбеку;
- `MODEL` — модель OpenRouter (за замовчуванням `openrouter/free`).

### 2. Запустіть контейнери

```bash
docker compose up -d --build
```

Після запуску сервіси доступні за адресами:
- **Mock Shop**: [http://localhost:3000](http://localhost:3000) (всередині Docker: `http://mock-shop:3000`)
- **n8n**: [http://localhost:5678](http://localhost:5678)

### 3. Згенеруйте API-ключ у n8n (для деплою та `n8n-mcp`)

1. Відкрийте [http://localhost:5678](http://localhost:5678) та завершіть первинне налаштування облікового запису власника.
2. Перейдіть у меню профілю (лівий нижній кут) → **Settings** → **n8n API**.
3. Натисніть **Create an API key**, скопіюйте ключ і додайте його в `.env` як `N8N_API_KEY`.

### 4. Задеплойте воркфлоу в n8n

```bash
node n8n/deploy.mjs
```

Скрипт створить або оновить обидва воркфлоу в n8n, активує їх та очистить webhook у Telegram для коректної роботи polling. Також JSON-файли з папки `n8n/` можна імпортувати вручну через інтерфейс n8n (**Import from File**).

Після цього відкрийте свого Telegram-бота та надішліть `/start` або `/menu`.

## Тестування та хаос-режими

### Ручна мутація та скидання цін

```bash
# Випадково змінити 2–3 товари (±5–20% ціни, інколи статус наявності)
curl -X POST http://localhost:3000/mutate

# Повернути початкові ціни та наявність
curl -X POST http://localhost:3000/reset
```

Для автоматичної мутації можна передати інтервал у секундах:

```bash
AUTO_MUTATE_SEC=30 docker compose up -d --build
```

### Ендпоинти `mock-shop`

| Метод та шлях | Опис |
| --- | --- |
| `GET /` | Вітрина каталогу з кнопками мутації, скидання та швидкими посиланнями на режими хаосу |
| `GET /product/:sku` | Стандартна картка товару (`.product-title`, `.price`, `.stock-status`) |
| `GET /product/:sku?mode=dirty` | Брудне форматування цін та статусів (`від 14 500,50 грн.`, `UAH`, `₴`, `Немає в наявності`) |
| `GET /product/:sku?mode=broken_css` | Змінені CSS-класи (`.cost-v2-val`, `.avail-box`) для перевірки LLM-фоллбеку |
| `GET /product/:sku?mode=error` | 50% шанс HTTP `503`/`403`, інакше нормальна відповідь із затримкою 1.5 с |
| `GET /product/:sku?mode=chaos` | Випадковий вибір одного з режимів на кожен запит |
| `POST /mutate` | Мутація 2–3 товарів із поверненням JSON-diff (`before` / `after`) |
| `POST /reset` | Скидання каталогу до початкового стану |
| `GET /api/state` | Поточний стан каталогу в JSON |
| `GET /health` | Healthcheck-ендпоинт для Docker |
