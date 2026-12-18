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
  готовит ExoPlayer после ошибки источника. При обновлении expo-audio патч
  переносится или удаляется, если upstream научился сам.
- Cleartext HTTP для стенда: Android — `usesCleartextTraffic` через
  `expo-build-properties`, iOS — `NSAllowsArbitraryLoads` в `app.json`.
  Перед выдачей на телефон с HTTPS-сервером это сужается (задача выдачи).
- Фон iOS: `UIBackgroundModes` — `audio`, `fetch`, `processing`.
- Схема возврата `ougi://`; Android присылает `ougi:///auth` — нормализует
  `src/app/+native-intent.tsx`.

## Сервер

Ougi проверяется против стенда Hibiki с отдельной БД, по одному серверу на
платформу (`PUBLIC_URL` = адрес, видимый устройством): Android — `http://10.0.2.2:8791`,
iOS — `http://localhost:8792`. Адрес по умолчанию — `EXPO_PUBLIC_HIBIKI_URL`, иначе
`:8790` хоста; меняется полем на экране входа. Порты и аккаунты сервисов — в их
`.ai/map/dev-env.md`; перед запуском проверяй занятые порты.

## Секреты

Токен устройства — только `expo-secure-store`. Ключи подписи, сертификаты,
профили, `.env`, `storage/` и проверочные данные — вне git. Доказательства
проверок — `storage/verification/<задача>/`.

## Выдача на устройства

Пока не выполнялась (задача 01 — без деплоя). Android — APK, iPhone — по решению
владельца (TestFlight или локальная установка). См. [deploy](../../.claude/skills/deploy/SKILL.md).
