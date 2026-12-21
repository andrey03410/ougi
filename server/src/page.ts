import type { Release } from "./release.ts";

const escape = (value: string) => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function layout(title: string, body: string) {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0f0e14">
<title>${escape(title)}</title>
<link rel="icon" href="/assets/favicon.png">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body><main>
<header class="brand"><img src="/assets/icon.png" alt=""><div><h1>Ougi</h1><p>Приложение для Android · все сервисы Kaname</p></div></header>
${body}
</main></body>
</html>`;
}

function megabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}

function date(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow" });
}

export function downloadPage(login: string, release: Release | null) {
  const download = release
    ? `<section class="card">
  <dl class="facts">
    <dt>Версия</dt><dd>${escape(release.versionName)}</dd>
    <dt>Выпуск</dt><dd>${escape(date(release.publishedAt))}</dd>
    <dt>Размер</dt><dd>${escape(megabytes(release.size))}</dd>
  </dl>
  <a class="button" href="/download/ougi.apk" download>Скачать APK</a>
  <p class="note hash">SHA-256: ${escape(release.sha256)}</p>
</section>`
    : `<section class="card"><p class="error">Сборка приложения ещё не выложена. Загляните позже.</p></section>`;
  return layout("Ougi для Android", `${download}
<section class="card">
  <h2>Как установить</h2>
  <ol>
    <li>Скачайте APK на телефоне и откройте его из уведомления или папки «Загрузки».</li>
    <li>Если Android спросит, разрешите браузеру установку приложений.</li>
    <li>Откройте Ougi и войдите через Kaname — тем же аккаунтом, что здесь.</li>
  </ol>
  <p class="note">Дальше приложение обновляется само: скачивает новую версию и ставит её, когда свёрнуто. Перед первым обновлением Ougi попросит один раз разрешить ему установку приложений.</p>
</section>
<footer><span>Вы вошли как ${escape(login)}</span>
<form method="post" action="/api/auth/logout"><button class="link" type="submit">Выйти</button></form></footer>`);
}

export function messagePage(title: string, text: string, action?: { href: string; label: string }) {
  return layout(`${title} · Ougi`, `<section class="card"><h2>${escape(title)}</h2><p>${escape(text)}</p>
${action ? `<a class="button" href="${escape(action.href)}">${escape(action.label)}</a>` : ""}</section>`);
}
