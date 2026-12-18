# Технические решения

Автономный режим: решения T01… приняты агентом ([бриф](brief.md#режим)).
Сторонние API сверены с документацией Expo SDK 58 (`docs.expo.dev/versions/v58.0.0`).

## Исходная система

- Ougi: только документы, кода нет.
- Hibiki (`../hibiki`, main `c8911d3`): Fastify 5, JSON API `/api/*`, файлы
  `/files/:id` и звуковое представление `/files/:id/audio` с HEAD и Range
  (`apps/server/src/app.ts`). Владелец запроса — cookie-сессия или
  `Authorization: Bearer hib_…` (`auth.ts: userByToken`), при Kaname — проверка
  центрального доступа на каждый запрос. Проверка `Origin` касается только
  запросов с заголовком `Origin` (приложение его не шлёт).
- Вход: локальный (`/api/auth/login`) или Kaname (`/api/auth/kaname/login?next=`,
  `next` — белый список путей). Личные токены — `ApiToken`, без срока, отзыв в
  настройках.
- Компактная карточка записи со своими файлами, хэшами и видеорядом уже строится
  для подключённых сервисов: `consumer-library.ts: consumerItems` (задача 31).
- Контракты — Zod-схемы `packages/contracts/src/index.ts`; ядро правил плейлистов —
  `packages/core`.

## Решения

### T01. Структура репозитория

- **Решение:** Expo-проект в корне репозитория (`src/app` — маршруты Expo Router,
  `src/features/<область>` — экраны и логика, `src/lib` — API, хранилище, плеер,
  загрузки, `src/ui` — примитивы дизайна). Один пакет: второй сервис добавит
  модуль, а не пакет.

### T02. Стек

- Expo SDK 58, React Native 0.88, TypeScript, Expo Router (вкладки + стек),
  TanStack Query для серверных данных, Zustand для состояния плеера и загрузок.
- Звук — `expo-audio` (фон, экран блокировки `setActiveForLockScreen`), видео —
  `expo-video`, YouTube — `react-native-youtube-iframe` (WebView).
- Файлы — `expo-file-system` (`File.createDownloadTask` с заголовками, прогрессом,
  паузой и продолжением), метаданные и состояние загрузок — `expo-sqlite`,
  токен — `expo-secure-store`, сеть — `@react-native-community/netinfo`, фон —
  `expo-background-task`, вход — `expo-web-browser` + `expo-crypto` (PKCE).
- Development build (`expo run:android` / `expo run:ios`), не Expo Go.
- Альтернатива для звука — `react-native-track-player`; переход на неё, если
  `expo-audio` не даст кнопок «след./пред.» на экране блокировки (проверяется
  в реализации, результат — в verify.md).

### T03. Вход с устройства (парная задача Hibiki 34)

- Варианты: (а) токены устройств в Kaname — новый OAuth-сервер для приложений и
  проверка токенов Kaname во всех сервисах; (б) вход устройства в Hibiki поверх
  существующего входа сайта, токен — разновидность `ApiToken`.
- **Решение:** (б). Kaname в этой поставке не меняется: Hibiki уже является его
  клиентом, а Bearer-токены Hibiki проходят ту же проверку центрального доступа
  (приостановка в Kaname закрывает и приложение). Когда появится второй сервис,
  общий вход переносится в Kaname отдельной задачей.
- Поток: приложение создаёт `verifier`/`challenge` (S256) и `state`, открывает
  `GET /api/auth/device?challenge&state&name` в системном браузере. Нет сессии →
  вход сайта (Kaname `next=/api/auth/device/<id>` или локальная форма с `next`)
  → возврат. Есть сессия → одноразовый код (2 мин, хэш в памяти процесса) →
  `ougi://auth?code&state`. Приложение меняет код и `verifier` на токен
  `POST /api/auth/device/token` → `{ token, user }`.
- `ApiToken.kind = "device" | "agent"`; в настройках сайта устройства видны
  отдельно и отзываются; токен устройства не принимается в `/mcp`.
- Почему без access/refresh: пользователь один, токен отзывается на сайте и
  проверяется на каждом запросе; ротация не даёт выигрыша, а усложняет офлайн.

### T04. Синхронизация скачанного (парная задача Hibiki 34)

- **Решение:** `GET /api/offline/library` (только токен устройства или сессия):
  `{ revision, items: OfflineItem[] }`, где `OfflineItem` — `ConsumerItem` записи
  со своими файлами (основной файл с хэшем, размером и MIME, видеоряд, путь
  обложки). Плейлисты — существующий `GET /api/playlists/:id/resolve`.
  Маршрут — исключение из паритета MCP (владелец, В12): агенту нечего синхронизировать.
- Хранилище приложения (SQLite): `items` (снимок медиатеки для офлайна),
  `playlists` (снимок каталога и составов), `subscriptions` (all / playlist /
  item, флаг видео), `files` (fileId, хэш, путь, размер, роль audio/video/artwork,
  состояние), `pending_history`.
- Нужные файлы = объединение подписок → записи → (основной файл | звуковое
  представление без видео) + (видеоряд, если видео) + обложка. Разница с `files`
  → очередь загрузок и удалений. Смена хэша = новый файл; старый удаляется после
  успешной загрузки нового.
- Без видео для видеозаписи — `/files/:id/audio` (звук без перекодирования).
- Загрузка — во временное имя, проверка размера, затем переименование; Range-
  продолжение через `DownloadTask` (пауза/`savable`).
- Триггеры: запуск и возврат приложения, смена сети (NetInfo), фоновая задача
  (`expo-background-task`, 15 мин на Android; в iOS-симуляторе не работает — не
  проверяется). Файлы — только Wi‑Fi, если не разрешён мобильный интернет.

### T05. Плеер

- Очередь, перемешивание и повтор — по модели сайта (`packages/core/queue.ts`
  и `apps/web/src/player-model.ts` как образец), в JS. Один `AudioPlayer`
  с `replace()`; видео — `VideoView` в полноэкранном плеере; видеоряд песни —
  беззвучное видео, синхронизированное с позицией звука.
- Источник: локальный файл → кэш прослушанного → поток с заголовком `Authorization`.
- История прослушиваний — те же события, что у сайта (`listening-client.ts`),
  офлайн — в `pending_history`.

### T06. Связь с сервером и общие типы

- Типы ответов — копия нужных схем из `hibiki/packages/contracts` в
  `src/lib/hibiki/contracts.ts` (без общего пакета: репозитории раздельные,
  версии API не ведутся — при изменении контракта копия обновляется в той же
  парной задаче).
- Адрес сервера — настройка приложения, по умолчанию `EXPO_PUBLIC_HIBIKI_URL`;
  для эмулятора Android — `http://10.0.2.2:8790`, iOS-симулятора — `http://localhost:8790`.
  Для разработки по HTTP Android разрешает cleartext (`expo-build-properties`).

### T07. Дизайн

- Токены «Тихий звук» из `hibiki/.ai/design/README.md` → `src/ui/theme.ts`;
  шрифты Onest и Manrope из `hibiki/apps/web/public/fonts` (лицензия OFL).
- Примитивы: TagChip, QualityBadge, GenerativeCover, Pill, Button, Segmented,
  Sheet, Toast, Skeleton, ProgressRing.

## Android и iOS

- Фоновый звук: Android — foreground service `expo-audio`, iOS — `UIBackgroundModes: audio`.
- Фоновая синхронизация: Android — WorkManager через `expo-background-task`;
  iOS — BGTaskScheduler (не работает в симуляторе, проверяется только сборка).
- Загрузки: iOS — фоновая URLSession; Android — загрузки при работающем приложении
  и в фоновой задаче.
- Схема `ougi://` для возврата из входа — обе платформы.

## Контракт с сервисами

Парная задача [Hibiki 34](https://github.com/andrey03410/hibiki/tree/codex/34-mobile-access/.ai/features/34-mobile-access):
`/api/auth/device`, `/api/auth/device/:id`, `/api/auth/device/token`,
`/api/offline/library`, `ApiToken.kind`, `next` для входа. Прежних форм нет.
Kaname не меняется (T03).

## Затронутые зоны

- `.ai/map/architecture.md`, `.ai/map/dev-env.md` — переписываются по коду.
- Новые карточки: `hibiki-module.md` (экраны, плеер), `offline.md` (скачивание,
  синхронизация, хранилище).
