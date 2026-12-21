---
name: deploy
description: Используй, когда нужно выложить влитую версию Ougi — сайт с APK на VPS и обновление на телефоны владельца, — проверить выдачу или откатить версию.
---

# Выдача Ougi

Ougi выдаётся одним образом `ghcr.io/andrey03410/ougi:<sha>`: сайт `server/` и
внутри него подписанный APK этого коммита. Телефоны обновляются сами с сайта
(карточка [updates](../../../.ai/map/updates.md)); первый раз APK ставится со
страницы `https://<PUBLIC_HOST>:8448/download`.

## Порядок

1. **Что выдаём.** SHA `main` после слияния задачи `/feature`; CI `Production` на
   этом SHA зелёный: `check` → `image` (APK собран и запечён в опубликованный образ). `deploy` сам не
   идёт: `AUTO_DEPLOY` не задан.
2. **Парные задачи первыми.** Если менялся контракт Kaname или сервиса — сначала
   их выдача по их скиллам deploy, потом Ougi. Старая форма API не поддерживается:
   окно несовпадения короткое.
3. **Выдача:**
   ```bash
   gh workflow run production.yml --repo andrey03410/ougi --ref main
   gh run watch --repo andrey03410/ougi $(gh run list --repo andrey03410/ougi --workflow production.yml --limit 1 --json databaseId -q '.[0].databaseId')
   ```
   `deploy` по SSH-ключу репозитория вызывает на VPS
   `/srv/friends/receive.sh ougi` → `release.sh ougi <sha>`: pull, `up -d --wait`,
   запись `OUGI_TAG` в `images.env`; при ошибке поднимается предыдущий образ.
4. **Проверка на проде** (только чтение и скачивание, без новых аккаунтов):
   - `curl -s https://<PUBLIC_HOST>:8448/healthz` → `{"status":"ok","release":true}`;
   - `curl -s https://<PUBLIC_HOST>:8448/api/config` → issuer Kaname и `ougi-app`;
   - `/download` без сессии → 302 на вход Kaname; страницу после входа и скачивание
     APK проверяет владелец сам (пароль владельца не вводим);
   - `docker compose --env-file images.env ps ougi` на VPS — `healthy`, тег = SHA.
5. **Чистка.** Удали старые образы ougi, оставив работающий и предыдущий
   (`docker images ghcr.io/andrey03410/ougi`).
6. **Телефон.** Установленное приложение подхватит выпуск при следующем запуске
   или в фоне: скачает по Wi‑Fi и поставит, когда свёрнуто и ничего не играет.
   Зафиксируй SHA, `versionCode` и результат в `verify.md` задачи.

## Первая выкладка на VPS (21.12.2026, уже сделано)

1. Kaname: `configure-identity.py --ougi --ougi-url https://<PUBLIC_HOST>:8448` в
   `/srv/kaname`, перезапуск Kaname; затем `python3 /srv/kaname/enable-site.py ougi
   --activate` — создаёт `/srv/friends/env/ougi.env`.
2. Копии `compose.yaml`, `Caddyfile`, `release.sh`, `authorized_keys` → `*.bak-<дата>`;
   правки из раздела «Устройство на VPS»; `docker compose config -q` и
   `caddy validate`; `docker compose up -d --wait caddy` (новый порт публикуется
   только пересозданием контейнера, сайты прерываются на секунды).
3. Выкладка Ougi по пункту 3 выше; проверка пункта 4 плюс страница входа Keycloak
   открывается без `invalid_scope` (клиенту `ougi` нужны scope по умолчанию).

## Откат

`gh workflow run production.yml --ref <предыдущий sha>` нельзя (deploy проверяет,
что SHA = `main`). Откат — на VPS: `bash /srv/friends/release.sh ougi <предыдущий
sha>` (образ ещё лежит, пункт 5). Телефоны не откатываются сами: у предыдущей
сборки меньший `versionCode`. Если сломана сборка — новый коммит с исправлением.

## Устройство на VPS

- `/srv/friends/compose.yaml`: сервис `ougi` (`ghcr.io/${IMAGE_OWNER}/ougi:${OUGI_TAG}`,
  `env/ougi.env`, без данных), caddy публикует `8448`.
- `Caddyfile`: блок `{$PUBLIC_HOST}:8448` без `app_site` — `Authorization` нужен
  приложению; cookie только `ougi_session` и `ougi_flow`. В блоке Hibiki `:8443`
  запросы с `Authorization: Bearer ey…` (JWT Kaname) идут в Hibiki без удаления
  заголовка.
- `env/ougi.env` — из `/srv/kaname/env/ougi.env` (`configure-identity.py --ougi
  --ougi-url https://<PUBLIC_HOST>:8448`, там же `OUGI_SESSION_SECRET`), переносится
  `python3 /srv/kaname/enable-site.py ougi --activate`; права 600.
- Пакет `ghcr.io/andrey03410/ougi` публичный (решение владельца 21.12.2026), как у
  Hibiki и Kaname. APK из образа без входа даёт только установку: приложение и сервисы без входа Kaname
  не работают, подпись ключом Ougi не даёт подменить обновление, код и так открыт. Секретов
  в образе нет — они приходят из `env/ougi.env` при запуске, ключ подписи удаляется в CI.
  Поэтому в образ нельзя класть секреты: перед выкладкой новых файлов в `server/`
  проверь, что `.dockerignore` и `Dockerfile` их не тянут.
- `authorized_keys`: `restrict,command="/srv/friends/receive.sh ougi"` — ключ
  `github-production-ougi`; секреты репозитория `DEPLOY_SSH_KEY`,
  `DEPLOY_SSH_KNOWN_HOSTS`, переменная `DEPLOY_HOST`.
- Подпись APK — секреты environment `production`: `OUGI_KEYSTORE_BASE64`,
  `OUGI_KEYSTORE_PASSWORD`, `OUGI_KEY_ALIAS`, `OUGI_KEY_PASSWORD`.

Ключи подписи, секреты сайта и токены не печатай в отчётах и не клади в git.
Перед правкой файлов VPS — копия рядом (`*.bak-<дата>`).
