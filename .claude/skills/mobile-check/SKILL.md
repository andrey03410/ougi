---
name: mobile-check
description: Используй для живой проверки Ougi на Android-эмуляторе и iOS-симуляторе — стенд Hibiki, сборка, Metro, вход, сценарии, офлайн, скриншоты, проверка файлов на устройстве и выключение. Рецепты для verify, раздел 3. Не для юнит-тестов и не для выдачи на телефоны (это deploy).
---

# mobile-check — живая проверка Ougi на эмуляторах

Раздел 3 [verify](../verify/SKILL.md) говорит, *что* подтвердить. Здесь — *как*:
рецепты, проверенные на этой машине в задаче 01. Нашёл способ лучше или рецепт
сломался — поправь его здесь в той же ветке.

Доказательства — в `storage/verification/<NN-slug>/` (вне git): скриншоты
`android-NN-<сцена>.png`, `ios-NN-<сцена>.png`, логи, хеши. Отчёт задачи
(`verify.md`, HTML-отчёт со скриншотами) ссылается на них.

## 0. Окружение (один раз на машину)

- Android SDK — `~/Library/Android/sdk`. `sdkmanager` из brew по умолчанию ставит
  пакеты в `/opt/homebrew/share/android-commandlinetools`: всегда добавляй
  `--sdk_root=$HOME/Library/Android/sdk`, иначе эмулятор не найдёт образ.
- Образ `system-images;android-36;google_apis;arm64-v8a`, AVD `ougi_pixel`
  (`avdmanager create avd -n ougi_pixel -k "<образ>" -d pixel_8`), в
  `~/.android/avd/ougi_pixel.avd/config.ini` — `hw.keyboard=yes`.
- iOS: Xcode, рантайм iOS 26, симулятор iPhone 17. `pod install` падает без
  UTF-8-локали: `export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8`.
- ffmpeg в системе нет — бери `../hibiki/node_modules/ffmpeg-static/ffmpeg`.
  Картинки — `sips` (ImageMagick и PIL нет).

## 1. Стенд Hibiki

Проверяем против **отдельного стенда**, не прода и не dev-базы владельца
(правила Hibiki: прод — только чтение). Стенд — своя БД и хранилище в
`../hibiki/storage/verification/<задача>/stand`, учётные записи —
`npm run account -- <login>` с `STORAGE_DIR`/`DATABASE_URL` стенда (пароль —
в `stand/accounts/<login>.json`). Нужны: аудио разных форматов (FLAC 24 бит,
MP3, AAC), видео, песня с видеорядом, запись только с YouTube, запись без
обложки, 2–3 плейлиста.

`PUBLIC_URL` сервера должен совпадать с адресом, по которому его видит
устройство: на него ведёт страница входа и возврат `ougi://auth`. Поэтому **два
сервера на одной БД**:

```bash
cd ../hibiki; ST=$PWD/storage/verification/<задача>/stand
# Android: эмулятор видит хост как 10.0.2.2
PORT=8791 HOST=127.0.0.1 PUBLIC_URL=http://10.0.2.2:8791 STORAGE_DIR=$ST DATABASE_URL=file:$ST/hibiki.db KANAME_ENABLED=false \
  npx tsx --env-file-if-exists=.env apps/server/src/main.ts >> $ST/server.log 2>&1 &
# iOS: симулятор видит хост как localhost
PORT=8792 HOST=127.0.0.1 PUBLIC_URL=http://localhost:8792 STORAGE_DIR=$ST DATABASE_URL=file:$ST/hibiki.db KANAME_ENABLED=false \
  npx tsx --env-file-if-exists=.env apps/server/src/main.ts >> $ST/server-ios.log 2>&1 &
# worker — один на стенд (замена файлов, задания)
STORAGE_DIR=$ST DATABASE_URL=file:$ST/hibiki.db npx tsx --env-file-if-exists=.env apps/worker/src/main.ts >> $ST/worker.log 2>&1 &
```

Адрес сервера вводится в поле на экране входа приложения (хранится в
`expo-sqlite/kv-store`). Останавливай стенд по PID из `lsof -nP -iTCP:<порт>`,
а не `pkill -f tsx…`: так можно убить чужой Hibiki.

Изменения на сервере для сценариев синхронизации — через API стенда с cookie
тестового входа: `PATCH /api/playlists/:id` (обязательны `title` и `definition`),
замена файла — `POST /api/items/:id/replacements/preview` (multipart, один файл) →
`POST …/replacements/:proposalId/confirm {acknowledgeExternalUse:true}`.

## 2. Сборка

Нативные папки генерируются (`/android`, `/ios` в .gitignore):

```bash
CI=1 npx expo prebuild --platform all --no-install
```

`expo-audio` в SDK 58 приходит готовым AAR, и `patches/expo-audio+*.patch`
(заголовки `Authorization` у треков плейлиста) на Android не действует, пока
модуль не собран из исходников. Это задано в `package.json`
(`expo.autolinking.android.buildFromSource: ["expo-audio"]`); после `npm install`
патч накладывает `postinstall: patch-package`. Признак, что патч не попал в сборку, —
ответ 401 на звук по сети в `logcat`.

Android (эмулятор запущен):

```bash
~/Library/Android/sdk/emulator/emulator -avd ougi_pixel -no-boot-anim -gpu host -no-snapshot-save &
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a > ../storage/gradle.log 2>&1
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

iOS (сначала `attach` инструмента симулятора):

```bash
cd ios && pod install
xcodebuild -workspace Ougi.xcworkspace -scheme Ougi -configuration Debug -sdk iphonesimulator \
  -destination 'id=<UDID>' -derivedDataPath build RCT_METRO_PORT=8082 build
# затем launch инструмента симулятора с ios/build/Build/Products/Debug-iphonesimulator/Ougi.app
```

## 3. Metro

Порт 8081 на этой машине занят Docker, поэтому Metro — на **8082**:

```bash
npx expo start --dev-client --port 8082
```

- iOS: сборка с `RCT_METRO_PORT=8082` (см. выше).
- Android: debug-сборка спрашивает `debug_http_host`. Задай его один раз:
  ```bash
  adb shell run-as dev.andrey03410.ougi sh -c 'mkdir -p shared_prefs; cat > shared_prefs/dev.andrey03410.ougi_preferences.xml' <<'EOF'
  <?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name="debug_http_host">10.0.2.2:8082</string></map>
  EOF
  ```
- После режима полёта Fast Refresh в Android не восстанавливается: перезапускай
  приложение — `adb shell am force-stop dev.andrey03410.ougi && adb shell am start -n dev.andrey03410.ougi/.MainActivity`.
- iOS: новый JS подхватывается повторным `launch` приложения.

## 4. Вход

«Войти» открывает `/api/auth/device` стенда: Custom Tab в Android,
`ASWebAuthenticationSession` в iOS (системный запрос «Ougi хочет использовать
localhost для входа» → «Продолжить»). Нет сессии сайта → форма входа Hibiki,
затем страница «Войти в Ougi?» → «Разрешить» → возврат в приложение.

- Тестовый пароль агент вводит **только** на стенде (`10.0.2.2`, `localhost`).
- Android: при первом запуске Chrome показывает своё приветствие — «Use without
  an account» / «No thanks». Текст — `adb shell input text '<...>'` (пробел — `%s`).
- iOS: действие `text` инструмента симулятора не печатает в веб-листе входа.
  Обход: `xcrun simctl pbcopy <UDID> <<< '<значение>'`, долгое нажатие на поле →
  «Вставить». После входа очисти буфер (`pbcopy <<< ''`).
- Android возвращает `ougi:///auth?...` (три косые) — это обрабатывает
  `src/app/+native-intent.tsx`.

## 5. Управление и снимки

Android (экран 1080×2400):

```bash
adb shell input tap X Y
adb shell input keyevent KEYCODE_BACK | KEYCODE_MEDIA_PLAY | KEYCODE_MEDIA_PAUSE | KEYCODE_MEDIA_NEXT
adb exec-out screencap -p > storage/verification/NN/android-<сцена>.png
```

Координаты — из дерева: `uiautomator dump` и разбор `text`/`content-desc`
с центрами `bounds`. Во время анимации (прогресс загрузки, плеер) dump падает
с `ERROR: could not get idle state` — тогда удали старый `/sdcard/ui.xml`
(иначе прочтёшь устаревший) и бери скриншот. Скриншот для просмотра агентом
уменьшай: `sips -Z 800 a.png --out small.png`.

Уведомление и медиасессия: `adb shell cmd statusbar expand-notifications`,
`adb shell dumpsys media_session | grep -E "description=|state="`.

iOS — инструмент симулятора: `inspect`/`tap` с `marker`, `screenshot`.
Снимок в файл: `xcrun simctl io <UDID> screenshot storage/verification/NN/ios-<сцена>.png`.
Экран блокировки — `button LOCK` дважды; воспроизведение должно продолжиться.

Под нагрузкой (сборка iOS параллельно с эмулятором) Android показывает «System UI
isn't responding» — «Close app», это эмулятор, не Ougi.

## 6. Сеть и офлайн

- Android, режим полёта: `adb shell cmd connectivity airplane-mode enable|disable`.
- Политика «только Wi‑Fi»: `adb shell svc wifi disable` — эмулятор остаётся на
  мобильной сети, экран «Скачанное» должен показать «Ждём Wi‑Fi».
- iOS-симулятор делит сеть с Mac, режима полёта нет. Офлайн проверяется
  остановкой сервера :8792 — приложение переходит в тот же режим «только
  прослушивание» с баннером «Hibiki не отвечает…» и само возвращается через
  ≤20 с после запуска сервера.
- История прослушиваний офлайн копится в `history_queue` и уходит после сети:
  сверяй id в `ListeningAttempt` стенда.
- Фоновая задача Android: `adb shell dumpsys jobscheduler | grep ougi`, запуск —
  `adb shell cmd jobscheduler run -f dev.andrey03410.ougi <jobId>`. В iOS-симуляторе
  BGTaskScheduler не работает.
- YouTube-записи в эмуляторе упираются в проверку YouTube «Sign in to confirm
  you're not a bot». Это ограничение окружения; капчу не обходим. Проверяй,
  что запись открывает встроенный YouTube-плеер и что для неё нет кнопки скачивания.

## 7. Файлы на устройстве и качество

```bash
adb shell run-as dev.andrey03410.ougi ls -la files/offline
adb shell run-as dev.andrey03410.ougi cat files/offline/<file> > /tmp/x   # затем shasum -a 256
adb shell run-as dev.andrey03410.ougi cat files/SQLite/ougi.db > ougi.db && sqlite3 ougi.db 'select role,state,count(*) from files group by 1,2'
```

iOS: `D=$(xcrun simctl get_app_container <UDID> dev.andrey03410.ougi data)` →
`$D/Documents/offline`, БД — `find "$D" -name ougi.db`, кэш прослушанного —
`$D/Library/Caches/listened`. Контейнер меняет путь при каждой переустановке,
поэтому в БД хранятся пути, а приложение перестраивает их от текущей папки.

Исходное качество: SHA-256 скачанного файла равен хэшу в его имени и в хранилище
Hibiki. Для звука без видео (`/files/:id/audio`) сравни поток, а не файл:

```bash
FF=../hibiki/node_modules/ffmpeg-static/ffmpeg
$FF -v error -i original.mp4 -map 0:a -c copy -f streamhash -hash sha256 -
$FF -v error -i phone_sound.m4a -map 0:a -c copy -f streamhash -hash sha256 -
```

## 8. Лог приложения

- Android: `adb logcat -s ReactNativeJS:V ReactNative:V`; нативное — `adb logcat | grep -i ougi`.
- Предупреждение «Cannot update lock screen metadata - service not connected» —
  признак, что метаданные шлются до активации экрана блокировки.
- Metro: вывод `npx expo start` (предупреждения JS обеих платформ).

## 9. Завершение

После проверки выключи всё, что запускал:

```bash
adb emu kill
xcrun simctl shutdown all      # и detach инструмента симулятора
```

Останови Metro (8082) и стенд (8791, 8792, worker) по PID.
