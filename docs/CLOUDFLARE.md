# Запуск админки в Cloudflare (без своего домена)

> Имена `usta-…` получаются из поля `id` в `apps/web/brand/brand.json`. Для другой мастерской подставьте её `id`, см. [`NEW-CLIENT.md`](NEW-CLIENT.md).

## Как это устроено

| Адрес | Что там | Кто может открыть |
|---|---|---|
| `https://usta-admin.<имя>.workers.dev/admin/` | админ-панель и её API | тот, кто знает общий пароль (см. «Вход по паролю» ниже) |
| `https://usta-api.<имя>.workers.dev` | работы и фото для сайта | все (только чтение; админ-API здесь выключен) |

Оба Worker'а используют одну базу D1 (`usta-db`) и три хранилища R2: `usta-originals` (оригиналы, закрытое), `usta-public` (фото для сайта), `usta-backup` (еженедельная копия базы).

Панель и её API находятся на одном адресе. Поэтому вход работает и в Safari на iPhone, хотя своего домена нет.

Настоящие id и настройки входа не попадают в git: конфигурации создаются в папке `.cloudflare/`, она в `.gitignore`. Почта для входа хранится в секретах Worker'а.

## Вход по паролю

Админка закрыта одним общим паролем (`AUTH_MODE=password`). Cloudflare Access для `usta-admin` выключен. Шаги 7–8 ниже описывают прежний вариант с кодом на почту, и при входе по паролю они не нужны.

* **Задать или сменить пароль** — в своём окне PowerShell, в папке проекта:
  ```powershell
  npm run admin:password
  ```
  Пароль вводится скрыто, дважды, минимум 10 символов. В Cloudflare уходит только его отпечаток (секрет `ADMIN_PASSWORD_HASH`), сам пароль нигде не хранится. После смены пароля все телефоны и компьютеры выходят из админки.
* После входа телефон помнит его 30 дней. Кнопка «Chiqish / Выйти» вверху завершает вход на этом устройстве.
* Защита от подбора: не больше 5 попыток за 10 минут с одного адреса и 50 со всех вместе. Каждый вход записывается в журнал действий.
* Пароль лучше длинный: несколько слов, например. Не пересылайте его в чатах. Если пароль мог попасть к чужим, просто смените его.

## Цена

При нынешних объёмах всё укладывается в бесплатные лимиты: Workers, D1, Access до 50 пользователей, R2 до 10 ГБ. Для включения R2 и Zero Trust Cloudflare может попросить привязать карту, но денег в пределах лимитов не спишет.

## Шаги (PowerShell, в папке проекта)

Команды ниже запускаете вы. Правила проекта запрещают Claude входить в Cloudflare и выкладывать код.

**1. Вход в Cloudflare** (откроется браузер):
```powershell
npx wrangler login
```

**2. База данных:**
```powershell
npx wrangler d1 create usta-db
```
Скопируйте `database_id` из ответа (вид `1a2b3c4d-...`).

**3. Хранилища фото.** Сначала в панели Cloudflare откройте раздел **R2 Object Storage** и включите его. Затем:
```powershell
npx wrangler r2 bucket create usta-originals
npx wrangler r2 bucket create usta-public
npx wrangler r2 bucket create usta-backup
```

**4. Конфигурация** (подставьте id из шага 2):
```powershell
npm run cf:config -- --d1 1a2b3c4d-...
```

**5. Таблицы в базе:**
```powershell
npm run cf:migrate
```
На вопрос о подтверждении ответьте `y`.

**6. Выложить оба Worker'а:**
```powershell
npm run cf:deploy
```
При первом запуске wrangler может попросить выбрать имя поддомена `workers.dev`. В конце он покажет два адреса: `usta-admin…` и `usta-api…`. Сохраните их.

**7. Закрыть админку входом (Cloudflare Access):**
1. Панель Cloudflare → **Workers & Pages** → `usta-admin` → **Settings** → **Domains & Routes** → у строки `workers.dev` включите **Cloudflare Access**.
2. Если Zero Trust ещё не настроен, Cloudflare попросит придумать имя команды (team name) и выбрать план **Free**.
3. **Zero Trust** → **Access controls** → **Applications** → приложение для `usta-admin` → **Edit**:
   * в **Policies** оставьте одно правило *Allow*: **Include → Emails** → ваш e-mail и e-mail отца;
   * в **Additional settings** скопируйте **Application Audience (AUD) Tag**.
4. Адрес команды: `<team name>.cloudflareaccess.com` (Zero Trust → Settings).

**8. Секреты входа** (каждая команда спросит значение):
```powershell
npx wrangler secret put ACCESS_TEAM_DOMAIN -c .cloudflare/wrangler.admin.jsonc
npx wrangler secret put ACCESS_AUD -c .cloudflare/wrangler.admin.jsonc
npx wrangler secret put ADMIN_EMAILS -c .cloudflare/wrangler.admin.jsonc
```
Что вводить:
* `ACCESS_TEAM_DOMAIN` — `<team name>.cloudflareaccess.com`, без `https://`;
* `ACCESS_AUD` — тег из шага 7;
* `ADMIN_EMAILS` — оба адреса через запятую, те же, что в шаге 7.

Worker сам проверяет подпись входа и список e-mail. Поэтому, даже если правило Access случайно ослабить, чужой человек в админку не попадёт.

**9. Проверка.** Откройте на телефоне `https://usta-admin.<имя>.workers.dev/admin/`. Cloudflare попросит e-mail и пришлёт код. После входа откроется панель.

## Подключить сайт на Vercel

Сначала отправьте изменения проекта в `main`.

Затем Vercel → проект → **Settings → Environment Variables**:

| Переменная | Значение | Когда ставить |
|---|---|---|
| `ADMIN_PANEL_URL` | `https://usta-admin.<имя>.workers.dev/admin/` | сразу: `/admin` на сайте будет вести в панель |
| `SITE_API_URL` | `https://usta-api.<имя>.workers.dev` | **только после того, как в облачной админке появятся работы** |

После изменения переменных нажмите **Redeploy**.

**Важно:** с `SITE_API_URL` сайт показывает только опубликованные работы из админки. Если поставить его при пустой базе, каталог на сайте станет пустым. 19 встроенных работ пока перенесены только в локальную админку (см. `docs/ADMIN.md`). Перенос их в облако — следующий шаг.

## Обновление после изменений в коде

```powershell
npm run cf:migrate   # если появились новые файлы в migrations/
npm run cf:deploy
```

**Платформа мастерских (migrations/0008_workshops.sql).** Перед первой выкладкой этой версии обязательно выполните `npm run cf:migrate`: миграция создаёт таблицы мастерских и аккаунтов и переносит «Настройки сайта» USTA в новую таблицу. Для входа мастерских по своим паролям добавьте секрет: `npx wrangler secret put SESSION_SECRET` (случайная строка не короче 16 символов).

**Безопасность платформы (migrations/0009_platform_safety.sql).** Тоже через `npm run cf:migrate`: добавляет одобрение мастерских (уже существующие считаются одобренными), коды восстановления пароля и «прочитано» у заявок. Формы заявок на страницах мастерских отправляются прямо из браузера в Worker, поэтому адрес сайта (например `https://ваш-сайт.vercel.app`) должен быть в `ALLOWED_ORIGINS`.

## Уведомления в Telegram

Сообщения отправляет ваш бот (создаётся у @BotFather, он выдаёт токен). Бот может писать человеку только по его числовому ID (не по @имени) и только после того, как человек сам открыл бота и нажал «Start».

* `TELEGRAM_BOT_TOKEN` — токен бота.
* `TELEGRAM_CHAT_ID` — куда идут заявки с главного сайта.
* `TELEGRAM_PLATFORM_CHAT_ID` — ваш личный ID (разработчик платформы). Сюда приходят: новая мастерская ждёт одобрения; заявки, отправленные на страницы других мастерских (с названием мастерской). Без него эти сообщения не отправляются, заявки мастерских видны только в их панелях.

Секреты нужны обоим Worker-ам (админка и публичный):

```powershell
npx wrangler secret put TELEGRAM_BOT_TOKEN -c .cloudflare/wrangler.admin.jsonc
npx wrangler secret put TELEGRAM_PLATFORM_CHAT_ID -c .cloudflare/wrangler.admin.jsonc
npx wrangler secret put TELEGRAM_BOT_TOKEN -c .cloudflare/wrangler.public.jsonc
npx wrangler secret put TELEGRAM_PLATFORM_CHAT_ID -c .cloudflare/wrangler.public.jsonc
```

Неотправленное (например, Telegram был недоступен) повторяется автоматически каждые 5 минут. Миграция `0010_workshop_notices.sql` (через `npm run cf:migrate`) нужна для уведомлений о новых мастерских; уже существующие мастерские о себе не сообщат.
