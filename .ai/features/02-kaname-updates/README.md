---
id: 02
title: Вход через Kaname, сайт Ougi и автообновление
track: product
stage: merged
branch: codex/02-kaname-updates
pr: https://github.com/andrey03410/ougi/pull/2
paired: https://github.com/andrey03410/kaname/tree/main/.ai/features/07-ougi-app, https://github.com/andrey03410/hibiki/tree/main/.ai/features/35-kaname-app-tokens
started: 2026-12-21
merged: 2026-12-21
---

# 02. Вход через Kaname, сайт Ougi и автообновление

Приложение входит через Kaname и открывает все сервисы аккаунта; главный экран —
сервисы (сейчас доступен Hibiki, остальные «Появится позже»). Новый сайт Ougi
со своим образом выдаёт APK любому участнику Kaname, а приложение само скачивает
и ставит обновления. **Автономный режим** по разрешению владельца 21.12.2026,
вплоть до выкладки.

## Стадии

- [x] Бриф — [brief.md](brief.md)
- [x] Продукт — [product.md](product.md)
- [x] Техника — [tech.md](tech.md)
- [x] План — [plan.md](plan.md)
- [ ] Реализация и QG — [verify.md](verify.md)
- [ ] Проверка владельцем (автономный режим)
- [ ] Влито
- [ ] Выдано на телефоны

## Парные задачи

- [Kaname 07. Приложение Ougi](https://github.com/andrey03410/kaname/tree/main/.ai/features/07-ougi-app) —
  клиенты Keycloak, вход без предела срока, список сервисов для сайта Ougi, плитка в кабинете.
- [Hibiki 35. Вход приложения через Kaname](https://github.com/andrey03410/hibiki/tree/main/.ai/features/35-kaname-app-tokens) —
  приём токена Kaname, удаление входа устройства Hibiki 34.

## Хвосты

- нет
