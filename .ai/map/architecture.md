# Архитектура

По коду задач 01 и 02. Решено владельцем: Expo (React Native) + TypeScript, Android
и iPhone, единственный пользователь, без версионирования API под старые сборки.

## Роли (решение владельца 21.12.2026)

- **Kaname** — админка: аккаунты, вход (Keycloak), доступы к сервисам, приостановка.
- **Сервисы** (Hibiki, позже Tsudoi, Asobiba, Douga) владеют своими данными,
  правилами, API и MCP. Ougi их не дублирует.
- **Ougi** — агрегатор: мобильное приложение и свой сайт `server/` (вход Kaname,
  страница скачивания APK, выпуски, список сервисов аккаунта). Данных и логики
  сервисов на сайте нет; веб-агрегатора нет и не планируется.

## Устройство приложения

```
src/app/            маршруты Expo Router: (tabs) — Медиатека · Плейлисты · Скачанное · Ещё (Hibiki);
                    стек — services (все сервисы), about (версия и обновления), player,
                    item/[id], playlist/*, tags/*, import, jobs, history, sharing,
                    share/[token], shared-playlists/[id], settings/*, login
src/features/<зона> экраны и логика: library, playlists, item, player, downloads, tags,
                    import, jobs, history, sharing, settings, updates, common
src/lib/            auth.ts (вход Kaname, токены), session.ts (вход/выход целиком),
                    services.ts (сервисы аккаунта с сайта Ougi), updates.ts (самообновление),
                    api.ts (fetch + Bearer, повтор после обновления токена),
                    config.ts (адреса сайта Ougi, Hibiki и issuer), query.ts,
                    hibiki/contracts.ts, offline/, player/
modules/ougi-updater/ локальный нативный модуль Android: установка APK через PackageInstaller
modules/ougi-downloads/ локальный нативный модуль Android: фоновое скачивание, SHA-256
plugins/            with-release-signing: подпись release ключом Ougi из переменных окружения
server/             сайт Ougi (Fastify) — карточка [site](site.md)
src/ui/             токены «Тихий звук», примитивы, лист, тосты, подтверждения
patches/            patch-package: expo-audio (заголовки треков, большие очереди)
```

Приложение — агрегатор с разделением по сервисам: экран «Сервисы» («Ещё → Все
сервисы») показывает сервисы аккаунта из `GET <Ougi>/api/me`. Сейчас открывается
только Hibiki; Tsudoi, Asobiba и Douga — заглушки «Появится позже», сервис без
доступа — «Нет доступа». Запуск открывает последний сервис (пока всегда Hibiki,
его вкладки — корень). Новый сервис добавит свою зону в `features/` и
`lib/<сервис>/` и свою группу маршрутов; Hibiki остаётся в корне.

## Связь с сервисами

```
 Ougi ── OIDC PKCE (ougi-app, offline_access) ─────────────────────────► Keycloak Kaname
      ── Bearer <JWT> /api/config, /api/me, /api/releases/latest[/apk] ─► сайт Ougi ──► Kaname /internal/v1/ougi/:subject
      ── Bearer <JWT> /api/*, /files/*, /api/items/:id/artwork ───────► Hibiki (адрес — из /api/me)
```

- Один токен доступа Kaname (`aud` = `ougi`, `hibiki`; `azp` = `ougi-app`) ходит
  во все сервисы; каждый сервис сам проверяет подпись по JWKS issuer и спрашивает
  у Kaname, активен ли аккаунт (Hibiki 35, Kaname 07).
- К Hibiki — тот же JSON API, что у сайта; логика на сервере. Только для
  приложения — `/api/offline/library` (исключение из паритета MCP).
- Типы Hibiki — копия схем в `src/lib/hibiki/contracts.ts`; меняются в парной
  задаче, без версий.
- Недоступный сервер при живой сети = режим «только прослушивание»
  ([offline](offline.md#сеть-и-сервер)).

## Вход и токены (задача 02)

1. `GET <Ougi>/api/config` → `{issuer, clientId: "ougi-app"}`; issuer запоминается.
2. PKCE S256 + `state`, системный браузер (`WebBrowser.openAuthSessionAsync`)
   открывает `<issuer>/protocol/openid-connect/auth`, scope `openid offline_access`,
   возврат `ougi://auth?code&state` (Android присылает `ougi:///auth`).
3. Обмен кода на `/token` без секрета → access (12 ч) + offline refresh без срока
   (О4: «без предела offline-входа»). Всё в `expo-secure-store`.
4. Обновление: за 2 ч до конца, при возврате в приложение и после 401 — один
   запрос на всех (`refreshTokens`). Новый токен пересобирает источники очереди
   плеера: expo-audio запоминает заголовок при создании источника.
5. Отказ Kaname (`invalid_grant`: отозван вход, приостановлен аккаунт) → `expired`:
   скачанное играет, синхронизация ждёт нового входа. Нет сети или Kaname
   недоступен — токен остаётся, повтор позже.
6. Отзыв входа телефона — в профиле аккаунта Keycloak (сессии/приложения). Выход
   в приложении закрывает offline-сессию (`/logout` с refresh) и стирает токены и
   список сервисов; скачанное остаётся до явного удаления.

## Интерфейс

Нативные экраны без webview (В1), кроме встроенного YouTube-плеера для записей
только с YouTube. Токены «Тихий звук» из `hibiki/.ai/design/` — в `src/ui/theme.ts`,
шрифты Onest и Manrope. Мини-плеер — над вкладками и под экранами стека
(`StackMiniPlayer`), полный плеер — модальный экран `player`.
