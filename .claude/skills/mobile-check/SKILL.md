---
name: mobile-check
description: Используй для живой проверки Ougi на Android-эмуляторе и iOS-симуляторе — запуск, сборка, вход, сценарии, режим полёта, скриншоты, проверка файлов на устройстве и выключение. Рецепты для verify, раздел 3. Не для юнит-тестов и не для выдачи на телефоны (это deploy).
---

# mobile-check — живая проверка Ougi на эмуляторах

Раздел 3 [verify](../verify/SKILL.md) говорит, *что* подтвердить. Здесь — *как*:
проверенные рецепты для этой машины. Нашёл способ лучше или рецепт сломался —
поправь его здесь в той же ветке.

Доказательства — в `storage/verification/<NN-slug>/` (вне git): скриншоты
`android-*.png`, `ios-*.png`, логи, хеши. Отчёт задачи ссылается на них.

## 0. Окружение (один раз на машину)

- Android SDK — `~/Library/Android/sdk` (`ANDROID_HOME`). `sdkmanager` из brew
  ставит пакеты в `/opt/homebrew/share/android-commandlinetools`: ставь с
  `--sdk_root=$HOME/Library/Android/sdk`, иначе эмулятор не найдёт образ.
- Образ: `system-images;android-36;google_apis;arm64-v8a` (Apple Silicon).
- AVD: `avdmanager create avd -n ougi_pixel -k "system-images;android-36;google_apis;arm64-v8a" -d pixel_8`,
  в `~/.android/avd/ougi_pixel.avd/config.ini` — `hw.keyboard=yes`.
- iOS: Xcode и рантайм iOS 26; симулятор iPhone 17. Инструмент симулятора в
  приложении Claude (`attach`) сам его загружает и показывает панель.

## 1. Сервер Hibiki локально

Ougi проверяется против **локального** Hibiki, не прода (данные прода не пишем,
см. правила Hibiki). Из репозитория `hibiki` по его dev-env: dev-сервер на
`:8790`, вход паролем, учётная запись `npm run account -- <login>` (пароль —
в `storage/accounts/<login>.json`). Нужны записи: несколько аудио разных
форматов, видео, песня с видеорядом, запись только с YouTube, 2–3 плейлиста
(ручной и умный).

Адрес сервера в приложении по умолчанию: Android-эмулятор — `http://10.0.2.2:8790`,
iOS-симулятор — `http://localhost:8790` (`src/lib/config.ts`). Другой адрес —
`EXPO_PUBLIC_HIBIKI_URL` или поле на экране входа.

## 2. Сборка и запуск

Нативные папки генерируются (`/android`, `/ios` в .gitignore):

```bash
CI=1 npx expo prebuild --platform all --no-install
```

Android (эмулятор запущен, `adb devices` видит его):

```bash
~/Library/Android/sdk/emulator/emulator -avd ougi_pixel -no-boot-anim -gpu host -no-snapshot-save &
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Metro для debug-сборки: `npx expo start --dev-client` (или `npx expo start` и
`adb reverse tcp:8081 tcp:8081`), затем открыть приложение. Первая сборка
Gradle — 5–10 минут, дальше инкрементально.

iOS: `npx expo run:ios --device "iPhone 17"` (Pods ставятся сами). Перед этим
`attach` инструмента симулятора, чтобы панель была открыта во время сборки.

## 3. Вход

Экран входа → «Войти» открывает системный браузер с `/api/auth/device` Hibiki;
там обычный вход Hibiki (локально — логин и пароль тестовой учётной записи из
`storage/accounts/`), подтверждение «Разрешить устройство», возврат по
`ougi://auth`. В Android-эмуляторе это Custom Tab, в iOS — `ASWebAuthenticationSession`
(системный запрос «Ougi хочет войти…» подтверждается кнопкой «Продолжить»).

Тестовые пароли вводит агент только на локальном сервере (`10.0.2.2`, `localhost`).

## 4. Управление и снимки

Android:

```bash
adb shell input tap X Y              # координаты в пикселях экрана (1080×2400)
adb shell input text 'abc'           # пробел — %s
adb shell input keyevent KEYCODE_BACK
adb exec-out screencap -p > storage/verification/NN/android-<сцена>.png
adb shell uiautomator dump /sdcard/ui.xml && adb pull /sdcard/ui.xml   # дерево с bounds и текстами
```

iOS — инструмент симулятора: `inspect` для дерева и координат, `tap` с `marker`,
`screenshot`. Снимок в файл: `xcrun simctl io booted screenshot storage/verification/NN/ios-<сцена>.png`.

## 5. Сеть и офлайн

- Android, режим полёта: `adb shell cmd connectivity airplane-mode enable|disable`.
  Только Wi‑Fi выкл: `adb shell svc wifi disable` (эмулятор останется на «мобильной»
  сети — проверка политики «только Wi‑Fi»).
- iOS-симулятор делит сеть с Mac: офлайн проверяется остановкой локального Hibiki
  (сервер недоступен = `NETWORK`); честный режим полёта — только на Android.
- Фоновая задача: `adb shell cmd jobscheduler run -f dev.andrey03410.ougi <jobId>`
  (id — `adb shell dumpsys jobscheduler | grep ougi`).

## 6. Файлы на устройстве

```bash
adb shell run-as dev.andrey03410.ougi ls -la files/offline
adb shell run-as dev.andrey03410.ougi sha256sum files/offline/<file>
adb shell run-as dev.andrey03410.ougi sqlite3 files/SQLite/ougi.db 'select state,count(*) from files group by 1'
```

Хеш скачанного файла сравнивается с `sha256` оригинала в хранилище Hibiki —
исходное качество, побайтно.

iOS: `xcrun simctl get_app_container booted dev.andrey03410.ougi data` → `Documents/offline`.

## 7. Лог приложения

`adb logcat -s ReactNativeJS:V ReactNative:V` — JS-ошибки и `console.*`.
iOS — вывод `npx expo run:ios` / Metro.

## 8. Завершение

После проверки выключи всё, что запускал:

```bash
adb emu kill
xcrun simctl shutdown all
```

и останови Metro и локальный Hibiki. Инструмент симулятора — `detach`.
