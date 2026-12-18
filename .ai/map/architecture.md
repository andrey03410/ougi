# Архитектура

По коду задачи 01. Решено владельцем: Expo (React Native) + TypeScript, Android
и iPhone, единственный пользователь, без версионирования API под старые сборки.

## Устройство приложения

```
src/app/            маршруты Expo Router: (tabs) — Медиатека · Плейлисты · Скачанное · Ещё;
                    стек — player, item/[id], playlist/*, tags/*, import, jobs, history,
                    sharing, share/[token], shared-playlists/[id], settings/*, login
src/features/<зона> экраны и логика: library, playlists, item, player, downloads, tags,
                    import, jobs, history, sharing, settings, common
src/lib/            api.ts (fetch + Bearer), auth.ts (вход устройства, токен в SecureStore),
                    config.ts (адрес сервера), query.ts (TanStack Query),
                    hibiki/contracts.ts (копия схем Hibiki), offline/ (скачивание),
                    player/ (очередь, движок, история)
src/ui/             токены «Тихий звук», примитивы, лист, тосты, подтверждения
patches/            patch-package: expo-audio (заголовки треков на Android)
```

Сейчас в приложении один сервис — Hibiki; второй (Tsudoi, Asobiba) добавит свою
зону в `features/` и `lib/<сервис>/`, а оболочка (вкладки «Ещё», вход) станет
переключателем сервисов. Подробности зон — [hibiki-module](hibiki-module.md),
[offline](offline.md).

## Связь с сервисами

```
 Ougi ── HTTP JSON /api/*, Authorization: Bearer <токен устройства> ──► Hibiki
      ── /files/:id, /files/:id/audio, /api/items/:id/artwork (Range) ──►
```

- Тот же JSON API, что у сайта. Логика (права, плейлисты, теги) — на сервере;
  приложение её не дублирует.
- Только для приложения: `/api/auth/device*` (вход) и `/api/offline/library`
  (снимок медиатеки) — парная задача Hibiki 34; исключение из паритета MCP (В12).
- Типы — копия нужных схем в `src/lib/hibiki/contracts.ts`; меняются вместе с
  сервером в парной задаче, без версий.
- Недоступный сервер при живой сети = режим «только прослушивание», как без сети
  ([offline](offline.md#сеть-и-сервер)).

## Вход и токены

1. Приложение создаёт PKCE `verifier/challenge` и `state`, открывает
   `GET /api/auth/device?challenge&state&name` в системном браузере
   (`WebBrowser.openAuthSessionAsync`: iOS — ASWebAuthenticationSession,
   Android — Custom Tab).
2. Нет сессии сайта → обычный вход Hibiki (Kaname или пароль) → страница
   «Войти в Ougi?» → «Разрешить» → `ougi://auth?code&state`.
3. `POST /api/auth/device/token {code, verifier}` → `{ token, user }`; токен —
   `ApiToken.kind = "device"`, хранится в `expo-secure-store`.
4. Один долгий токен без refresh: пользователь один, токен проверяется на каждом
   запросе и отзывается на сайте («Устройства»); приостановка в Kaname закрывает
   и приложение. Список устройств — только на сайте (сервер не отдаёт его токену
   устройства).
5. Выход удаляет токен на сервере и в SecureStore; скачанное остаётся до явного
   удаления и играет без токена.

## Интерфейс

Нативные экраны без webview (В1), кроме встроенного YouTube-плеера для записей
только с YouTube. Токены «Тихий звук» из `hibiki/.ai/design/` — в `src/ui/theme.ts`,
шрифты Onest и Manrope. Мини-плеер — над вкладками и под экранами стека
(`StackMiniPlayer`), полный плеер — модальный экран `player`.
