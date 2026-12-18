# Карта зон

Карточки описывают устройство Ougi, его границы, ограничения и способы проверки.
Начинай с карточки затронутой зоны; при изменении поведения обновляй её в той же
ветке. Результаты живой проверки фиксируются в папке текущей задачи, а проверочные
файлы — в `storage/` вне git.

| Зона | Карточка | Основной код |
|---|---|---|
| Окружение, сборка и проверки | [dev-env](dev-env.md) | `package.json`, `app.json`, `patches/` |
| Архитектура, связь с сервисами, вход | [architecture](architecture.md) | `src/app`, `src/lib/api.ts`, `src/lib/auth.ts` |
| Модуль Hibiki: экраны и плеер | [hibiki-module](hibiki-module.md) | `src/features`, `src/lib/player` |
| Офлайн: скачивание и синхронизация | [offline](offline.md) | `src/lib/offline` |

Новые карточки (модуль Tsudoi, push) добавляются вместе с кодом. Рабочий процесс:
[feature](../../.claude/skills/feature/SKILL.md), [verify](../../.claude/skills/verify/SKILL.md),
рецепты эмуляторов — [mobile-check](../../.claude/skills/mobile-check/SKILL.md).
