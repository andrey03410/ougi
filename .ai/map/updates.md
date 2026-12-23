# Сборка релиза и самообновление (Android)

Задача 02. Решения владельца: APK скачивает любой участник Kaname; обновление
скачивается и ставится само.

## Версия и подпись

- `app.config.ts`: `android.versionCode` = `OUGI_VERSION_CODE`, иначе число коммитов
  (`git rev-list --count HEAD`); `version` — из `app.json`. Название выпуска —
  `"<version> (<versionCode>)"`.
- Подпись release — ключ Ougi (PKCS12, alias `ougi`, RSA 4096). Плагин
  `plugins/with-release-signing.js` берёт `OUGI_KEYSTORE_PATH`,
  `OUGI_KEYSTORE_PASSWORD`, `OUGI_KEY_ALIAS`, `OUGI_KEY_PASSWORD`; без них release
  подписывается debug-ключом (только для локальных проверок). Ключ — у владельца
  (`storage/signing/`, вне git) и в секретах GitHub environment `production`.
  **Потеря ключа = переустановка с потерей скачанного**: Android не обновит
  приложение с другой подписью.
- `scripts/build-release.sh` — prebuild, `assembleRelease` только arm64-v8a, копия в
  `server/release/` и `release.json` (`scripts/release-manifest.mjs`).

## Как приложение обновляется

`src/lib/updates.ts` + нативный модуль `modules/ougi-updater`:

1. Проверка `GET <Ougi>/api/releases/latest` — при запуске, при возврате в
   приложение (не чаще раза в час) и в фоновой задаче `ougi-offline-sync`.
2. Новее установленной → скачивание в `cache/updates/` по правилу сети
   скачиваний (Wi‑Fi или разрешённая мобильная сеть), размер сверяется.
3. Установка, когда приложение свёрнуто и ничего не играет: `PackageInstaller`
   session, проверка SHA-256, `USER_ACTION_NOT_REQUIRED` на Android 12+
   (разрешения `REQUEST_INSTALL_PACKAGES`, `UPDATE_PACKAGES_WITHOUT_USER_ACTION`).
   На Xiaomi тихая установка отклоняется системой, поэтому там (и на Android до 12) этого шага нет: сразу шаг 4
   ([задача 06](../features/06-update-confirm/README.md)).
4. Если Android просит подтверждения (Xiaomi — всегда; `STATUS_PENDING_USER_ACTION`, первая
   установка из приложения, нет разрешения «Установка из этого источника») —
   баннер «Обновление Ougi готово» и кнопка в «Ещё → О приложении».
5. `minVersionCode` выше установленной — экран «Нужно обновление» поверх всего.

Скачанная музыка, очередь и вход переживают обновление: та же подпись и
`applicationId`, данные приложения не трогаются. iPhone самообновления нет:
`ougi-updater` только для Android, экран «О приложении» пишет об этом.
