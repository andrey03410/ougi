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

## 1. Стенд: Kaname + сайт Ougi + Hibiki

С задачи 02 приложение входит через Kaname (Keycloak), поэтому стенд — вся
цепочка, без прода и dev-баз владельца. Всё в `storage/stand/` (вне git), порты
1950x–1958x. Эмулятор Android ходит на те же `localhost`-адреса через
`adb reverse`: тогда `iss` токена совпадает у телефона, сайта и Hibiki.

| Что | Как | Порт |
|---|---|---|
| Postgres 17 | Docker `ougi-stand-db`, сеть `ougi-stand`, `../kaname/deploy/init-db.sh` | 19532 |
| Keycloak 26.8.2 | Docker `ougi-stand-kc`, `start --import-realm`, `KC_HOSTNAME=http://localhost:19580` | 19580 |
| Kaname | `../kaname`: `prisma migrate deploy`, `npm run build`, `node dist/server/bootstrap.js < accounts.json`, `node dist/server/index.js` | 19500 |
| Hibiki | `../hibiki`: `tsx apps/server/src/main.ts` + worker, `STORAGE_DIR`/`DATABASE_URL` стенда | 19504 |
| Сайт Ougi | `server/`: `node --import tsx src/main.ts`, `OUGI_RELEASE_DIR=storage/stand/release` | 19548 |

1. Env и realm — из `python3 ../kaname/deploy/prepare.py storage/stand/prep localhost`,
   затем `sed` адресов: `https://localhost:8447→http://localhost:19580`,
   `:8446→19500`, `:8443→19504`, `:8448→19548`, `http://kaname:3000` и
   `http://hibiki:8790` → `localhost`, `@kaname-db:5432→@localhost:19532`
   (для Kaname) и `//kaname-db:5432→//ougi-stand-db:5432` (для Keycloak).
   В `ougi.env` добавь `OUGI_SESSION_SECRET` (`openssl rand -hex 32`).
2. Пароль тестового участника (`dimma` — у него доступ `hibiki: user`) задай через
   admin API Keycloak (`reset-password`, `requiredActions: []`) и сохрани в
   `storage/stand/env/test-login.env`. Вводи его только на стенде.
3. Медиатека Hibiki — копия стенда прошлой задачи
   (`../hibiki/storage/verification/ougi-01/stand` → `…/ougi-02/stand`),
   `npm run db:deploy`, логин тестового пользователя переименовать в логин участника
   Kaname и привязать: `npm run kaname:bind -- <User.id> <sub>` (логины обязаны
   совпадать, иначе `identity_mismatch`).
4. Android: `for p in 19580 19548 19504 19500; do adb reverse tcp:$p tcp:$p; done`
   (после перезапуска эмулятора — заново). iOS-симулятор видит `localhost` сам.
5. Сборка для стенда: `EXPO_PUBLIC_OUGI_URL=http://localhost:19548`.

Останавливай процессы по PID (`lsof -nP -iTCP:<порт> -sTCP:LISTEN`), контейнеры —
`docker rm -f ougi-stand-kc ougi-stand-db && docker network rm ougi-stand`.
Чужие контейнеры (`atnext-*` и др.) не трогай.

Изменения на сервере для сценариев синхронизации — через API Hibiki:
`PATCH /api/playlists/:id` (обязательны `title` и `definition`), замена файла —
`POST /api/items/:id/replacements/preview` → `…/replacements/:proposalId/confirm`.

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

«Войти через Kaname» берёт `{issuer, clientId}` с `<сайт Ougi>/api/config` и
открывает страницу входа Keycloak: Custom Tab в Android,
`ASWebAuthenticationSession` в iOS (системный запрос «Ougi хочет использовать
localhost для входа» → «Продолжить»). После входа Keycloak возвращает
`ougi://auth?code&state`, приложение меняет код на токены.

- Тестовый пароль агент вводит **только** на стенде (`localhost`).
- Android: при первом запуске Chrome показывает своё приветствие — «No thanks».
  Поля формы Keycloak не видны в `uiautomator`: координаты — со снимка экрана.
  Текст — `adb shell input text '<...>'`; после ошибки входа поле пароля сдвигается
  вниз — бери координаты с нового снимка.
- iOS: действие `text` инструмента симулятора не печатает в веб-листе входа.
  Обход: `xcrun simctl pbcopy <UDID> <<< '<значение>'`, долгое нажатие на поле →
  «Вставить». После входа очисти буфер (`pbcopy <<< ''`).
- Android возвращает `ougi:///auth?...` (три косые) — это обрабатывает
  `src/app/+native-intent.tsx`.

## 4а. Релиз и самообновление (Android)

Самообновление работает только между сборками **одной подписи**, поэтому
проверяется на release-сборках с ключом Ougi (`storage/signing/signing.env`):

```bash
set -a; . storage/signing/signing.env; set +a
OUGI_VERSION_CODE=100 EXPO_PUBLIC_OUGI_URL=http://localhost:19548 scripts/build-release.sh
cp server/release/* storage/stand/release/        # выпуск N на сайте стенда
```

1. Установка как у владельца: Chrome эмулятора → `http://localhost:19548/download` →
   вход → «Скачать APK» → «Files» → «Загрузки» → APK → разрешить источник →
   «Install». Установщик записи — `com.google.android.packageinstaller`.
2. Сборка N+1 (`OUGI_VERSION_CODE=101`) → в `storage/stand/release/`.
3. Приложение: «Ещё → О приложении → Проверить» (или возврат в приложение) →
   скачивание → свернуть (`adb shell input keyevent KEYCODE_HOME`) при паузе плеера →
   установка. `adb shell dumpsys package dev.andrey03410.ougi | grep versionCode`.
4. Проверь, что вход, скачанное и очередь сохранились.

R8 в release выключен (`enableMinifyInReleaseBuilds: false` в `app.json`): с ним
WorkManager падал при старте (`WorkDatabase_Impl.<init>`).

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

## 6а. Очередь на большой медиатеке и в фоне

На десятке записей очередь всегда быстрая. Стенду нужны тысячи: записи, связанные с
короткими файлами, плюс несколько десятков по 20 МБ. Проверяй release-сборку —
в debug JS в разы медленнее.

```bash
LOG=$PWD/storage/verification/NN/proxy.log RATE=17000000 node scripts/check-proxy.mjs &   # 19505 → 19504
adb reverse tcp:19504 tcp:19505          # телефон ходит в Hibiki через журнал запросов
adb shell input keyevent KEYCODE_POWER   # погасить экран
adb shell dumpsys battery unplug; adb shell dumpsys deviceidle force-idle   # Doze; назад: unforce, battery reset
adb shell dumpsys jobscheduler | grep -A30 "JOB #.*/1121"                   # задание, uidt
adb shell am kill dev.andrey03410.ougi   # процесс убит системой; force-stop отменяет и задание
```

Смотри в журнале паузы между файлами, число файлов в минуту на экране и с погашенным
экраном, `range` после обрыва. `svc wifi disable` → задание снято, `enable` →
система запускает его сама. SHA-256 докачанных файлов сверяй с хэшем в имени.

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
