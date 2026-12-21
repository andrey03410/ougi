# Сайт Ougi (`server/`)

Задача 02. Отдельный сайт агрегатора: вход Kaname, страница скачивания APK,
выпуски для самообновления, список сервисов аккаунта для приложения. Данных и
логики сервисов здесь нет (роль — [architecture](architecture.md#роли-решение-владельца-21122026)).

## Стек и запуск

Node 22, Fastify 5, openid-client 6, jose, zod, tsx (TypeScript без сборки).
Отдельный пакет: свои `package.json`, тесты и typecheck; корневые jest, tsc и Metro
его не видят.

```bash
cd server && npm ci
npm test && npm run typecheck          # node:test + Fastify inject, локальный JWKS
PORT=… OUGI_PUBLIC_URL=… … npm start   # переменные — ниже
```

## Маршруты

| Путь | Доступ | Что делает |
|---|---|---|
| `/`, `/download` | сессия сайта, иначе вход | страница скачивания: версия, кнопка «Скачать APK», как установить |
| `/download/ougi.apk` | сессия | файл выпуска |
| `/api/auth/kaname/login`, `/callback` | — | OIDC клиента `ougi` (PKCE, nonce), cookie `ougi_flow` 10 мин → `ougi_session` 12 ч |
| `POST /api/auth/logout` | `Origin` = сайт | конец сессии сайта и Keycloak |
| `/api/config` | открыт | `{issuer, clientId}` для входа приложения |
| `/api/me` | Bearer JWT | `{login, services:[{id,title,url,state}]}`: `available`/`denied`/`soon` |
| `/api/releases/latest`, `/apk` | Bearer или сессия | `release.json` + ссылка; файл APK |
| `/healthz` | открыт | `{status, release}` — есть ли выпуск в образе |

Каждый запрос с сессией или токеном спрашивает Kaname
`GET /internal/v1/ougi/:subject` (Bearer `KANAME_SERVICE_TOKEN`, кэш 60 с): 403 —
аккаунт приостановлен или неизвестен, сайт отвечает 403. JWT проверяется по JWKS
issuer: `iss`, `exp`, `aud ∋ ougi`, `azp = ougi-app`; ошибка — 401
`{code:"token_invalid"}`. Сервисы в `/api/me` — из `sites` Kaname; готовые в
приложении сейчас только `hibiki` (`SERVICES` в `src/app.ts`), остальные `soon`.

## Переменные

`PORT` (8080), `HOST`, `OUGI_PUBLIC_URL`, `OUGI_SESSION_SECRET` (≥32),
`OUGI_RELEASE_DIR` (`release/`), `KANAME_OIDC_ISSUER`, `KANAME_OIDC_CLIENT_ID`
(`ougi`), `KANAME_OIDC_CLIENT_SECRET`, `KANAME_APP_CLIENT_ID` (`ougi-app`),
`KANAME_URL`, `KANAME_SERVICE_TOKEN`. Kaname пишет всё, кроме
`OUGI_SESSION_SECRET`, скриптом `configure-identity.py --ougi`.

## Выпуск в образе

`release/ougi.apk` + `release/release.json` (`versionCode`, `versionName`, `sha256`,
`size`, `publishedAt`, `minVersionCode`) кладёт CI (`scripts/build-release.sh`) перед
`docker build server`. Без файлов сайт работает, но `/api/releases/latest` — 404, а
страница пишет «Сборка ещё не выложена». `minVersionCode` — из
`server/release-policy.json`: поднимай, когда старые сборки уже не работают с
сервисами (приложение покажет обязательное обновление). Обновления — карточка
[updates](updates.md).

Образ публичный (решение владельца 21.12.2026): APK из него можно взять без входа, это
допустимо — без входа Kaname приложение не работает, а подмену обновления не даёт
подпись. Секреты в образ не кладутся: всё приходит из env при запуске.
