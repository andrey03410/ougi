import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import type { Config } from "./config.ts";
import { IssuerUnavailable, TokenError, type Flow, type Identity, type Person } from "./identity.ts";
import { AccessError, type Account } from "./kaname.ts";
import { downloadPage, messagePage } from "./page.ts";
import { currentRelease } from "./release.ts";
import { seal, unseal } from "./sealed.ts";

const SESSION = "ougi_session";
const FLOW = "ougi_flow";
const SESSION_SECONDS = 12 * 60 * 60;
const FLOW_SECONDS = 10 * 60;
const PUBLIC = new URL("../public/", import.meta.url);
const ASSETS: Record<string, string> = { "site.css": "text/css; charset=utf-8", "icon.png": "image/png", "favicon.png": "image/png" };

/** Services of the aggregator in display order; only Hibiki can be opened for now (О5). */
const SERVICES = [
  { id: "hibiki", title: "Hibiki", ready: true },
  { id: "tsudoi", title: "Tsudoi", ready: false },
  { id: "asobiba", title: "Asobiba", ready: false },
  { id: "douga", title: "Douga", ready: false },
] as const;

export type Deps = { config: Config; identity: Identity; account: (subject: string) => Promise<Account> };

export async function makeApp({ config, identity, account }: Deps) {
  const app = Fastify({ logger: false, bodyLimit: 4096, requestTimeout: 0 });
  await app.register(cookie);
  const cookieOptions = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: config.secure };

  app.addHook("onSend", async (req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff").header("Referrer-Policy", "same-origin").header("X-Frame-Options", "DENY")
      .header("Content-Security-Policy", "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self' " + new URL(config.issuer).origin + "; frame-ancestors 'none'; base-uri 'none'");
    if (!reply.hasHeader("Cache-Control")) reply.header("Cache-Control", "no-store");
  });
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AccessError) return reply.code(error.statusCode).send({ message: error.message });
    if (error instanceof TokenError) return reply.code(401).send({ code: "token_invalid", message: error.message });
    if (error instanceof IssuerUnavailable) return reply.code(503).send({ code: "issuer_unavailable", message: error.message });
    const status = typeof (error as { statusCode?: unknown }).statusCode === "number" ? (error as { statusCode: number }).statusCode : 500;
    if (status >= 500) console.error(JSON.stringify({ event: "request_failed", message: (error as Error).message }));
    return reply.code(status).send({ message: status >= 500 ? "Сервис временно недоступен." : "Не удалось обработать запрос." });
  });

  const callback = new URL("/api/auth/kaname/callback", config.publicUrl).href;

  function session(req: FastifyRequest): Person | null {
    const value = unseal<Person>(config.sessionSecret, "session", req.cookies[SESSION]);
    return value?.subject && value.login ? { subject: value.subject, login: value.login } : null;
  }
  /** The app's Kaname token (T01): audience `ougi`, issued to `ougi-app`. */
  async function bearer(req: FastifyRequest): Promise<Person | null> {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;
    return identity.verifyAppToken(header.slice(7));
  }
  /** Bearer or site session, and an active Kaname account. */
  async function caller(req: FastifyRequest, allowSession: boolean): Promise<Account> {
    const person = (await bearer(req)) ?? (allowSession ? session(req) : null);
    if (!person) throw new TokenError("Нужен вход через Kaname");
    return account(person.subject);
  }

  app.get("/healthz", async () => ({ status: "ok", release: (await currentRelease(config.releaseDir)) !== null }));
  app.get("/", async (_req, reply) => reply.redirect("/download"));
  app.get<{ Params: { name: string } }>("/assets/:name", async (req, reply) => {
    const type = ASSETS[req.params.name];
    if (!type) return reply.code(404).send({ message: "Не найдено" });
    return reply.type(type).header("Cache-Control", "public, max-age=3600").send(await readFile(new URL(req.params.name, PUBLIC)));
  });

  app.get("/api/auth/kaname/login", async (_req, reply) => {
    const { url, flow } = await identity.start(callback);
    reply.setCookie(FLOW, seal(config.sessionSecret, "flow", flow, FLOW_SECONDS), { ...cookieOptions, maxAge: FLOW_SECONDS });
    return reply.redirect(url);
  });
  app.get("/api/auth/kaname/callback", async (req, reply) => {
    const flow = unseal<Flow>(config.sessionSecret, "flow", req.cookies[FLOW]);
    reply.clearCookie(FLOW, cookieOptions);
    if (!flow) return reply.code(400).type("text/html; charset=utf-8")
      .send(messagePage("Вход не завершён", "Начните вход заново.", { href: "/api/auth/kaname/login", label: "Войти через Kaname" }));
    let person: Person;
    try {
      const url = new URL(callback);
      url.search = new URL(req.url, config.publicUrl).search;
      person = await identity.finish(url, flow);
    } catch {
      return reply.code(400).type("text/html; charset=utf-8")
        .send(messagePage("Вход не завершён", "Kaname не подтвердил вход. Попробуйте ещё раз.", { href: "/api/auth/kaname/login", label: "Войти через Kaname" }));
    }
    try {
      await account(person.subject);
    } catch (error) {
      if (!(error instanceof AccessError)) throw error;
      return reply.code(error.statusCode).type("text/html; charset=utf-8").send(messagePage("Доступ закрыт", error.message));
    }
    reply.setCookie(SESSION, seal(config.sessionSecret, "session", person, SESSION_SECONDS), { ...cookieOptions, maxAge: SESSION_SECONDS });
    return reply.redirect("/download");
  });
  app.post("/api/auth/logout", async (req, reply) => {
    if (req.headers.origin !== config.publicUrl) return reply.code(403).send({ message: "Не удалось подтвердить запрос." });
    reply.clearCookie(SESSION, cookieOptions);
    return reply.redirect((await identity.endSessionUrl(config.publicUrl + "/signed-out")) ?? "/signed-out", 303);
  });
  app.get("/signed-out", async (_req, reply) => reply.type("text/html; charset=utf-8")
    .send(messagePage("Вы вышли", "Сеанс на этом сайте завершён.", { href: "/download", label: "Войти снова" })));

  async function pageAccount(req: FastifyRequest, reply: FastifyReply): Promise<Account | null> {
    const person = session(req);
    if (!person) {
      reply.redirect("/api/auth/kaname/login");
      return null;
    }
    try {
      return await account(person.subject);
    } catch (error) {
      if (!(error instanceof AccessError)) throw error;
      if (error.statusCode === 403) reply.clearCookie(SESSION, cookieOptions);
      reply.code(error.statusCode).type("text/html; charset=utf-8").send(messagePage("Доступ закрыт", error.message));
      return null;
    }
  }
  app.get("/download", async (req, reply) => {
    const who = await pageAccount(req, reply);
    if (!who) return reply;
    const current = await currentRelease(config.releaseDir);
    return reply.type("text/html; charset=utf-8").send(downloadPage(who.login, current?.release ?? null));
  });
  async function sendApk(reply: FastifyReply) {
    const current = await currentRelease(config.releaseDir);
    if (!current) return reply.code(404).send({ message: "Сборка ещё не выложена." });
    return reply.type("application/vnd.android.package-archive")
      .header("Content-Length", String(current.release.size))
      .header("Content-Disposition", `attachment; filename="ougi-${current.release.versionName.replace(/[^\w.]+/g, "-").replace(/^-+|-+$/g, "")}.apk"`)
      .send(createReadStream(current.apk));
  }
  app.get("/download/ougi.apk", async (req, reply) => {
    if (!(await pageAccount(req, reply))) return reply;
    return sendApk(reply);
  });

  app.get("/api/config", async () => ({ issuer: config.issuer, clientId: config.appClientId }));
  app.get("/api/me", async req => {
    const who = await caller(req, false);
    const available = new Map(who.sites.map(site => [site.id, site.url]));
    return {
      login: who.login,
      services: SERVICES.map(service => {
        const url = available.get(service.id) ?? null;
        const state = !service.ready ? "soon" : url ? "available" : "denied";
        return { id: service.id, title: service.title, url: state === "available" ? url : null, state };
      }),
    };
  });
  app.get("/api/releases/latest", async (req, reply) => {
    await caller(req, true);
    const current = await currentRelease(config.releaseDir);
    if (!current) return reply.code(404).send({ message: "Сборка ещё не выложена." });
    return { ...current.release, apk: "/api/releases/latest/apk" };
  });
  app.get("/api/releases/latest/apk", async (req, reply) => {
    await caller(req, true);
    return sendApk(reply);
  });
  return app;
}
