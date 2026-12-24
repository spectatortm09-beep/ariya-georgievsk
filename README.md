# Ария — Мастерская сладостей (г. Георгиевск)

Full-stack веб-приложение для сети кофеен «Ария — Мастерская сладостей» (2 точки: ул. Пушкина, 68 и ул. Калинина, 105/1):
- заказ со столов по QR-кодам (`/menu?cafe=1&table=4`),
- гостевой режим с переключателем точек, ручным выбором стола или заказом на вынос (`/menu`),
- динамическая темизация интерфейса через CSS-переменные (`classic` — изумруд и золото, `loft` — терракота и чёрный),
- live-экран приёма заказов для персонала (`/staff`) с автоопросом каждые 5 секунд и звуковым колокольчиком (Web Audio API),
- уведомления в Telegram Bot API и управление через Django Admin (`/admin`).

## Структура проекта

- `backend/` — Django + Django REST Framework + SQLite (локально) / PostgreSQL (продакшен) + Pillow + qrcode.
- `frontend/` — React (Vite) + Tailwind CSS + Lucide Icons.

## Локальный запуск

### 1. Backend (`backend/`)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

> В Windows, если PowerShell блокирует `.ps1`-скрипты, можно вызывать Python напрямую: `.\.venv\Scripts\python.exe ...` без активации окружения.

Создайте файл `.env` на основе `.env.example` (локальный `.env` уже подготовлен):

```powershell
Copy-Item .env.example .env
```

Основные переменные окружения в `backend/.env`:
- `SECRET_KEY` — секретный ключ Django (обязательно замените в продакшене).
- `DEBUG` — `True` локально, `False` в продакшене.
- `ALLOWED_HOSTS` — разрешённые домены через запятую (`localhost,127.0.0.1,aria.makreev.ru`).
- `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` — домены фронтенда через запятую.
- `DATABASE_URL` — оставьте пустым для SQLite или укажите URL PostgreSQL (`postgres://user:password@host:5432/ariya`).
- `TELEGRAM_BOT_TOKEN` — токен Telegram-бота от `@BotFather` (если пустой, уведомления просто пропускаются без ошибок).
- `TELEGRAM_DEFAULT_CHAT_ID` — общий fallback Chat ID, если у конкретной точки не задан свой `telegram_chat_id` в админке.

Примените миграции, загрузите тестовые данные и сгенерируйте QR-коды:

```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_data
.\.venv\Scripts\python.exe manage.py generate_qr --domain=https://aria.makreev.ru
```

Запуск API-сервера:

```powershell
.\.venv\Scripts\python.exe manage.py runserver
```

После запуска:
- API: `http://127.0.0.1:8000/api/`
- Django Admin: `http://127.0.0.1:8000/admin/` (логин/пароль: `admin` / `admin`)
- Сгенерированные картинки меню: `backend/media/menu/`
- Сгенерированные QR-коды столов: `backend/media/qr_codes/`

### 2. Frontend (`frontend/`)

Откройте второй терминал:

```powershell
cd frontend
npm install
npm run dev
```

> Если PowerShell ругается на политику выполнения скриптов при `npm`, используйте `npm.cmd install` и `npm.cmd run dev`.

После запуска Vite проксирует `/api` и `/media` на `http://127.0.0.1:8000`, поэтому всё работает сразу:
- Главная (выбор точки): `http://localhost:5173/`
- Меню (Пушкина, 68, гостевой): `http://localhost:5173/menu?cafe=1`
- Меню (Калинина, 105/1, гостевой): `http://localhost:5173/menu?cafe=2`
- Меню в режиме QR-стола: `http://localhost:5173/menu?cafe=1&table=4`
- Live-экран персонала: `http://localhost:5173/staff` (логин/пароль: `admin` / `admin`)

## Что делает `seed_data`

Команда идемпотентна (можно запускать повторно):
- создаёт суперпользователя `admin` / `admin`,
- создаёт 2 кофейни («Ария • Пушкина, 68» с 8 столами и «Ария • Калинина, 105/1» с 12 столами),
- создаёт 4 категории и 12 позиций меню,
- генерирует квадратные заглушки изображений `600x600 px` через Pillow в `media/menu/`,
- добавляет «Прага» и «Паста Карбонара» в стоп-лист для первой точки (Пушкина, 68).

## Что делает `generate_qr`

Генерирует PNG-карточки для всех столов каждой точки в `backend/media/qr_codes/` со ссылкой вида `<domain>/menu?cafe=<id>&table=<num>` и текстовой подписью адреса и номера стола.

Для локальной проверки можно указать свой локальный адрес:

```powershell
.\.venv\Scripts\python.exe manage.py generate_qr --domain=http://localhost:5173
```

## Production-замечания

- Для деплоя фронтенда отдельно от бэкенда укажите `VITE_API_BASE_URL=https://api.example.com` при сборке `npm run build`.
- Для PostgreSQL раскомментируйте `psycopg[binary]` в `backend/requirements.txt` и задайте `DATABASE_URL` в `.env`.
- Обязательно смените пароль `admin` и `SECRET_KEY` перед выходом в прод.
