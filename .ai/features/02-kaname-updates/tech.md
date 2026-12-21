# Техника

Автономный режим: решения T01… приняты агентом. Это **общий контракт** трёх задач:
Kaname 07 и Hibiki 35 ссылаются на разделы T01–T05.

## Исходная система (проверено по коду 21.12.2026)

- Ougi 01: вход устройства Hibiki 34 (`src/lib/auth.ts`, PKCE через системный браузер,
  токен `hib_…` в SecureStore), адрес Hibiki в `src/lib/config.ts`, все запросы и
  источники медиа — `Authorization: Bearer` из `authHeaders()`.
- Kaname: Fastify + Postgres, вход сайтов через Keycloak 26.8 (realm `kaname`,
  на каждую площадку конфиденциальный клиент, PKCE S256). Права и активность
  аккаунта — только в БД Kaname (`Account.active`, `grants`), Keycloak их не знает.
  Площадки спрашивают `GET /internal/v1/access/:subject` своим ключом.
- VPS: `/srv/friends` (compose `friends`: caddy + площадки, образы
  `ghcr.io/andrey03410/<app>:<sha>`, `release.sh`, `receive.sh` с ключом на площадку),
  `/srv/kaname` (Kaname, Keycloak, Postgres). Caddy публикует порты 443, 8443–8447;
  блок площадки снимает `Authorization` (`app_site`), кроме отдельных маршрутов
  (`/mcp`, загрузки). Порты публикует Docker, ufw их не фильтрует.
- Hibiki: `onRequest` в `app.ts` принимает Bearer `ApiToken` и сессию, при Kaname —
  `ownerAccess` на каждый запрос; профиль связан с Keycloak по `kanameIssuer` +
  `kanameSubject`.

## T01. Клиенты Keycloak и токен приложения

- **Решение:**
  - `ougi-app` — публичный клиент приложения: Authorization Code + PKCE S256,
    `redirectUris=["ougi://auth"]`, без secret, без direct grants, опциональный scope
    `offline_access`. Мапперы аудитории: `aud` содержит `ougi` и `hibiki` (следующие
    сервисы добавляются так же). Время жизни access-токена клиента — 12 ч
    (`access.token.lifespan=43200`): источники медиа в очереди плеера получают
    заголовок при создании, 5 минут не хватило бы.
  - `ougi` — конфиденциальный клиент сайта Ougi, как у остальных площадок:
    `https://<host>:8448/api/auth/kaname/callback`, PKCE S256.
  - Realm: `offlineSessionIdleTimeout` = 3650 дней, `offlineSessionMaxLifespanEnabled=false` —
    вход телефона фактически бессрочный (О4). Другие клиенты offline-сессии не просят.
  - Роль `offline_access` есть у всех участников (в составе `default-roles-kaname`
    и явно у импортированных).
- **Токен приложения:** `iss` = `KANAME_OIDC_ISSUER`, `azp=ougi-app`, `aud ⊇ {ougi, hibiki}`,
  `sub` = subject Kaname, `preferred_username`, подпись RS256 (JWKS Keycloak).
- **Отзыв:** «Выйти» в приложении завершает offline-сессию (`/logout` с refresh-токеном);
  профиль аккаунта Keycloak («Приложения») отзывает вход телефона. Уже выданный
  access-токен живёт до 12 ч: украденный телефон сохраняет доступ к сервисам до 12 ч,
  если аккаунт не приостановлен. Приостановка в Kaname действует в течение минуты
  (сервисы спрашивают Kaname и помнят ответ 60 с).

## T02. Kaname для сайта Ougi (Kaname 07)

- Конфигурация (обе или ни одной): `KANAME_OUGI_URL` (origin сайта),
  `KANAME_OUGI_SERVICE_TOKEN` (≥32, не совпадает с другими).
- `GET /internal/v1/ougi/:subject`, `Authorization: Bearer <KANAME_OUGI_SERVICE_TOKEN>` →
  `200 { subject, login, sites: [{ id, url }] }` — площадки, к которым у активного
  аккаунта есть доступ (как плитки `/api/me`); неизвестный или приостановленный
  аккаунт → 403; чужой ключ → 401. Снаружи `/internal/*` закрыт Caddy.
- Кабинет: в `/api/me` поле `apps: [{ id: "ougi", url: "<KANAME_OUGI_URL>/download" }]`,
  карточка «Ougi — приложение для Android» у **всех** участников со ссылкой «Скачать»
  и подсказкой, где отозвать вход телефона (профиль аккаунта).
- Развёртывание: `prepare.py` (новая установка) и `configure-identity.py --ougi`
  (действующая) создают клиентов T01, настройки realm и роль `offline_access`,
  пишут `env/ougi.env` (OIDC клиента `ougi`, ключ T02) и дописывают `KANAME_OUGI_*` в
  `kaname.env`. Повторный запуск идемпотентен.

## T03. Hibiki принимает токен приложения (Hibiki 35)

- При `KANAME_ENABLED=1` `Authorization: Bearer <JWT>` (три сегмента base64url, не `hib_…`)
  проверяется по JWKS издателя `KANAME_OIDC_ISSUER`: подпись, `iss`, `exp`,
  `aud ∋ hibiki`, `azp = KANAME_APP_CLIENT_ID` (по умолчанию `ougi-app`).
  Профиль — по `kanameIssuer`+`kanameSubject`; если его ещё нет — тот же путь, что у
  первого входа на сайт через Kaname. Права — `centralAccess` с кэшем 60 с (как у агента).
- Ошибка токена → 401 `{ code: "token_invalid" }` (приложение обновит токен);
  нет доступа → 403. `/mcp` JWT не принимает.
- Удаляется вход устройства Hibiki 34: `/api/auth/device*`, страница согласия,
  токены `device`, раздел «Устройства» сайта. `/api/offline/library` остаётся.
- Без Kaname (локальный режим) приложение не входит: стенд разработки — с Kaname.

## T04. Сайт Ougi (`server/` в этом репозитории)

- Node 22, Fastify 5, `openid-client`, `jose`, `zod`, TypeScript; образ
  `ghcr.io/andrey03410/ougi:<sha>`, порт контейнера 8080, внешний — 8448.
- Окружение: `OUGI_PUBLIC_URL`, `KANAME_OIDC_ISSUER`, `KANAME_OIDC_CLIENT_ID=ougi`,
  `KANAME_OIDC_CLIENT_SECRET`, `KANAME_APP_CLIENT_ID=ougi-app`, `KANAME_URL`
  (внутренний адрес Kaname), `KANAME_SERVICE_TOKEN` (ключ T02), `OUGI_SESSION_SECRET`,
  `OUGI_RELEASE_DIR` (по умолчанию `/app/release`).
- Маршруты:

  | Маршрут | Доступ | Ответ |
  |---|---|---|
  | `GET /` | все | 302 `/download` |
  | `GET /download` | сессия, иначе 302 на вход | страница скачивания |
  | `GET /download/ougi.apk` | сессия | APK, `Content-Disposition: attachment; filename=ougi-<версия>.apk` |
  | `GET /api/auth/kaname/login`, `/callback`, `POST /api/auth/logout` | все | вход сайта через клиент `ougi` |
  | `GET /api/config` | все | `{ issuer, clientId: "ougi-app" }` |
  | `GET /api/me` | Bearer приложения | `{ login, services: [{ id, title, url, state }] }` |
  | `GET /api/releases/latest` | Bearer или сессия | `{ versionCode, versionName, sha256, size, publishedAt, minVersionCode, apk }` |
  | `GET /api/releases/latest/apk` | Bearer или сессия | APK |
  | `GET /healthz` | все | `{ status: "ok" }` |

- `services`: известные `hibiki, tsudoi, asobiba, douga`; `state` = `available`
  (Hibiki есть в `sites` Kaname), `denied` (Hibiki без доступа), `soon` (остальные).
- Сессия: подписанная HMAC cookie `ougi_session` (subject, login, срок 12 ч),
  вход — cookie `ougi_flow` (state, nonce, verifier, 10 мин). Каждый запрос с сессией
  или Bearer спрашивает Kaname T02 (кэш 60 с): приостановленный аккаунт — 403.
- Bearer: `jose.jwtVerify` по JWKS издателя, `aud ∋ ougi`, `azp = ougi-app`.
- Выпуск лежит в образе: `release/ougi.apk` + `release/release.json`. Нет выпуска — 404.

## T05. Caddy на VPS

- Блок `{$PUBLIC_HOST}:8448` → `ougi:8080`, cookie только `ougi_session`/`ougi_flow`,
  `/internal/*` → 404, порт 8448 в публикации caddy.
- Hibiki 8443: запрос с `Authorization: Bearer ey…` (JWT приложения) проходит
  с заголовком; прочие Bearer на маршрутах сайта по-прежнему снимаются.

## T06. Подпись, версии и сборка APK

- Ключ подписи release создаётся один раз (`keytool`, RSA 4096, 50 лет), хранится в
  `storage/signing/` (вне git) и в секретах GitHub (`OUGI_KEYSTORE_BASE64`,
  `OUGI_KEYSTORE_PASSWORD`, `OUGI_KEY_ALIAS`, `OUGI_KEY_PASSWORD`). Потеря ключа =
  переустановка с потерей скачанного, поэтому копия у владельца обязательна.
- Плагин конфигурации `plugins/with-release-signing.js` добавляет `signingConfigs.release`
  из переменных окружения; без них release подписывается отладочным ключом (локально).
- `app.config.ts`: `android.versionCode` = `OUGI_VERSION_CODE` или число коммитов
  (`git rev-list --count HEAD`); `version` из `app.json`. Название версии —
  `<version> (<versionCode>)`. Права `REQUEST_INSTALL_PACKAGES`,
  `UPDATE_PACKAGES_WITHOUT_USER_ACTION`.
- Адрес сайта Ougi — `EXPO_PUBLIC_OUGI_URL` при сборке (по умолчанию адрес выкладки),
  в приложении меняется на экране входа (стенд).
- GitHub Actions `production.yml`: `apk` (arm64-v8a, release, подпись из секретов,
  `release.json` с SHA-256 и размером) → `image` (образ сайта с APK, проверка запуска,
  публикация на main) → `deploy` (ручной запуск, как у площадок).
- `minVersionCode` — из `server/release-policy.json`, повышается вручную, когда
  выпуск несовместим со старыми сборками (парная выкладка сервера).

## T07. Самообновление на Android

- Локальный модуль Expo `modules/ougi-updater` (Kotlin, iOS — нет):
  `canRequestInstalls()`, `openInstallSettings()`, `install(path, sha256)` →
  `"installed" | "confirm" | "failed:<причина>"` (`failed:busy` — установка уже идёт;
  незавершённая сессия установщика отменяется), `confirm()`.
  Проверяет SHA-256, ставит через `PackageInstaller` сессией; на API 31+
  `setRequireUserAction(USER_ACTION_NOT_REQUIRED)` — система ставит без вопроса, если
  приложение обновляет само себя и есть `UPDATE_PACKAGES_WITHOUT_USER_ACTION`
  ([SessionParams](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams)).
  `STATUS_PENDING_USER_ACTION` → намерение подтверждения сохраняется, `confirm()`
  показывает его, когда приложение на экране.
- `src/lib/updates.ts`: проверка при запуске, при возвращении на экран (не чаще раза
  в час) и в фоновой задаче; скачивание в `cache/updates/` по правилу сети офлайна;
  установка при уходе в фон, если плеер не играет и не идёт скачивание файлов;
  обязательное обновление качается в любой сети; состояние для «О приложении».
- Без разрешения «Установка из этого источника» установка невозможна: приложение
  один раз просит его баннером «Обновление Ougi скачано» и в «О приложении»; дальше
  обновления ставятся без вопросов.
- Подпись APK должна совпадать с установленной: отладочная сборка release-сборкой
  не обновляется (на эмуляторе для проверки ставится release-сборка).

## T08. Вход и сервисы в приложении

- `src/lib/auth.ts`: PKCE на `<issuer>/protocol/openid-connect/auth` (`client_id=ougi-app`,
  `scope=openid offline_access`, `redirect_uri=ougi://auth`), обмен кода на
  `/token`; оба токена в SecureStore (access-токен переживает перезапуск без сети),
  обновление за min(2 ч, половина срока) до истечения, по 401 любого запроса и
  скачивания (одно на всех), неудача сети — повтор через 5 мин. Только `invalid_grant`
  → «Войти» (баннер 01); сеть или сбой Keycloak → прежний токен, скачанное играет.
  Выход и новый вход отбрасывают ответ обновления, начатого для прежней сессии.
- Сайт Ougi отвечает 503 `issuer_unavailable`, если ключи Kaname недоступны
  (не 401: приложение не сбрасывает вход из-за сбоя).
- `src/lib/services.ts`: `GET /api/me` сайта Ougi, кэш в kv; адрес Hibiki берётся из
  него (вместо ручного адреса 01). Экран `services` и «Ещё → Все сервисы»;
  последний сервис — в kv.
- Маршруты Hibiki остаются в корне: следующий сервис получит свою группу маршрутов
  и зону `features/<сервис>`, `lib/<сервис>`.
- Источники очереди плеера сравниваются с учётом токена: после обновления токена
  неиграющие позиции получают новый заголовок (механизм `refreshSources` 01).

## Android и iOS

| | Android | iOS |
|---|---|---|
| Вход Kaname | Custom Tabs, `ougi:///auth` (как 01) | `ASWebAuthenticationSession` |
| Самообновление | T07 | нет (нет канала без аккаунта Apple) |
| Сборка | release APK из CI | симулятор из Xcode |

Нативная часть меняется (модуль, права, плагин) — нужна новая сборка; первая
установка на телефон — с сайта Ougi.

## Карточки и проверки

- Ougi: `architecture` (сайт Ougi, вход Kaname, сервисы), `dev-env` (стенд Kaname +
  Keycloak, release-сборка, adb reverse), новая `updates` (выпуск и самообновление),
  `offline` (токены), скиллы `deploy`, `mobile-check`, `verify`.
- Kaname, Hibiki — карточки своих задач.
- Устройства: Android — вход, сервисы, музыка, офлайн, обновление N→N+1; iOS — вход,
  сервисы, музыка. Выкладка — страница скачивания на проде.
