# Окружение и проверки

Подтверждено в задаче 01 (декабрь 2026). Рецепты живой проверки — в скилле
[mobile-check](../../.claude/skills/mobile-check/SKILL.md).

## Стек и версии

Expo SDK 58 · React Native 0.88 (New Architecture) · React 19 · TypeScript 6 ·
Expo Router (`expo-router/js-tabs` + стек) · TanStack Query 5 · Zustand ·
React Compiler · Jest (`jest-expo`). Node той же линии, что у сервисов (≥22).

Development build, не Expo Go: нужны нативные модули (expo-audio, expo-video,
expo-file-system, expo-sqlite, expo-background-task, expo-secure-store).

## Команды

```bash
npm install                    # postinstall: patch-package (патч expo-audio)
CI=1 npx expo prebuild --platform all --no-install   # /android и /ios — генерируемые, вне git
npx expo start --dev-client --port 8082              # Metro; 8081 на машине владельца занят Docker
```

Сборки — в [mobile-check §2](../../.claude/skills/mobile-check/SKILL.md#2-сборка):
`./gradlew assembleDebug` и `xcodebuild … RCT_METRO_PORT=8082`.

## Обязательная тройка

После последних правок, строго по порядку:

```bash
npm test                 # jest
npx expo export --platform android --platform ios --output-dir /tmp/ougi-export   # JS-бандлы обеих платформ (web нет)
npx tsc --noEmit
```

Затем живая проверка затронутых сценариев на Android и iOS по
[verify](../../.claude/skills/verify/SKILL.md).

## Нативные особенности

- `patches/expo-audio+58.0.12.patch` — треки плейлиста на Android несут свои
  HTTP-заголовки (`Authorization`). Действует только вместе с
  `expo.autolinking.android.buildFromSource: ["expo-audio"]` в `package.json`:
  иначе берётся готовый AAR без патча. Второй пункт патча — `Playable.play()` заново
  готовит ExoPlayer после ошибки источника. Третий — `addAll`: очередь на тысячи
  треков одним вызовом. iOS (`AudioPlaylist.swift`, тоже через `buildFromSource`):
  готовы только текущий трек и пять следующих, а замена соседнего не перезапускает
  текущий — `AVPlayerItem` на каждый из тысяч треков вешал приложение. Обновляй патч с
  `npx patch-package expo-audio --exclude 'android/build/|package\.json$'`, иначе в него
  попадут результаты сборки. При обновлении expo-audio патч
  переносится или удаляется, если upstream научился сам.
- Cleartext HTTP для стенда: Android — `usesCleartextTraffic` через
  `expo-build-properties`, iOS — `NSAllowsArbitraryLoads` в `app.json`.
  Перед выдачей на телефон с HTTPS-сервером это сужается (задача выдачи).
- Фон iOS: `UIBackgroundModes` — `audio`, `fetch`, `processing`.
- Схема возврата `ougi://`; Android присылает `ougi:///auth` — нормализует
  `src/app/+native-intent.tsx`.

## Сервер

Сайт Ougi — `server/` (Fastify, Node 22): `cd server && npm ci && npm test && npm run typecheck`,
запуск — `node --import tsx src/main.ts` с env из `configure-identity.py --ougi` Kaname
(`KANAME_OIDC_*`, `KANAME_APP_CLIENT_ID`, `KANAME_URL`, `KANAME_SERVICE_TOKEN`,
`OUGI_PUBLIC_URL`, `OUGI_SESSION_SECRET`), сборка в `OUGI_RELEASE_DIR`
(по умолчанию `server/release/`). Подробно — [site](site.md).

Живая проверка идёт на стенде Kaname + Keycloak + сайт Ougi + Hibiki (рецепт —
[mobile-check](../../.claude/skills/mobile-check/SKILL.md), раздел 1). Адрес сайта по
умолчанию — `EXPO_PUBLIC_OUGI_URL`, иначе прод `https://923573.cloud4box.ru:8448`;
меняется полем на экране входа. Адрес Hibiki приложение берёт из `/api/me` сайта.
Порты и аккаунты сервисов — в их `.ai/map/dev-env.md`; перед запуском проверяй
занятые порты.

Release-APK собирает `scripts/build-release.sh` (ключ — `OUGI_KEYSTORE_*`, локально
`storage/signing/`). `versionCode` по умолчанию — число коммитов; сборки стенда
получают явный `OUGI_VERSION_CODE` (100+) и на телефон владельца не ставятся: иначе
прод-обновления с меньшим кодом не придут.

## Секреты

Токены Kaname — только `expo-secure-store`. Ключи подписи, сертификаты,
профили, `.env`, `storage/` и проверочные данные — вне git. Доказательства
проверок — `storage/verification/<задача>/`.

## Выдача на устройства

Android — APK со страницы `https://923573.cloud4box.ru:8448/download` (вход Kaname),
дальше приложение обновляется само. iPhone — по решению владельца (TestFlight или
локальная установка). См. [deploy](../../.claude/skills/deploy/SKILL.md).
