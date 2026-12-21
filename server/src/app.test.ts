import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { makeApp } from "./app.ts";
import type { Config } from "./config.ts";
import { TokenError, type Identity } from "./identity.ts";
import { AccessError, type Account } from "./kaname.ts";
import { seal } from "./sealed.ts";

const secret = "s".repeat(40);
const apk = Buffer.from("fake apk bytes");
const release = {
  versionCode: 42, versionName: "0.2.0 (42)", size: apk.length, minVersionCode: 1,
  sha256: "a".repeat(64), publishedAt: "2026-12-21T10:00:00Z",
};

async function setup(options: { withRelease?: boolean; suspended?: boolean } = {}) {
  const releaseDir = await mkdtemp(join(tmpdir(), "ougi-release-"));
  if (options.withRelease !== false) {
    await writeFile(join(releaseDir, "release.json"), JSON.stringify(release));
    await writeFile(join(releaseDir, "ougi.apk"), apk);
  }
  const config: Config = {
    port: 0, host: "127.0.0.1", publicUrl: "https://ougi.example.test", secure: true, sessionSecret: secret, releaseDir,
    issuer: "https://id.example.test/realms/kaname", clientId: "ougi", clientSecret: "x", appClientId: "ougi-app",
    kanameUrl: "http://kaname:3000", kanameToken: "t".repeat(40),
  };
  const identity: Identity = {
    start: async () => ({ url: "https://id.example.test/auth?x=1", flow: { state: "st", nonce: "n", verifier: "v" } }),
    finish: async () => ({ subject: "sub-1", login: "andrey" }),
    endSessionUrl: async () => null,
    verifyAppToken: async token => {
      if (token !== "good") throw new TokenError("bad");
      return { subject: "sub-1", login: "andrey" };
    },
  };
  const account = async (subject: string): Promise<Account> => {
    if (options.suspended) throw new AccessError(403, "Доступ закрыт");
    return { subject, login: "andrey", sites: [{ id: "hibiki", url: "https://hibiki.example.test/" }, { id: "tsudoi", url: "https://t.example.test/" }] };
  };
  const app = await makeApp({ config, identity, account });
  const sessionCookie = `ougi_session=${seal(secret, "session", { subject: "sub-1", login: "andrey" }, 600)}`;
  return { app, sessionCookie };
}

test("download page sends a visitor without a session to the Kaname sign-in", async () => {
  const { app } = await setup();
  const response = await app.inject({ url: "/download" });
  assert.equal(response.statusCode, 302);
  assert.equal(response.headers.location, "/api/auth/kaname/login");
});

test("signed-in visitor sees the release and downloads the APK", async () => {
  const { app, sessionCookie } = await setup();
  const page = await app.inject({ url: "/download", headers: { cookie: sessionCookie } });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /0\.2\.0 \(42\)/);
  assert.match(page.body, /href="\/download\/ougi\.apk"/);
  const file = await app.inject({ url: "/download/ougi.apk", headers: { cookie: sessionCookie } });
  assert.equal(file.statusCode, 200);
  assert.equal(file.headers["content-type"], "application/vnd.android.package-archive");
  assert.match(String(file.headers["content-disposition"]), /ougi-0\.2\.0-42-\.apk|ougi-0\.2\.0-42\.apk|ougi-0\.2\.0-\(42\)/);
  assert.deepEqual(file.rawPayload, apk);
});

test("a forged session cookie is ignored", async () => {
  const { app } = await setup();
  const forged = `ougi_session=${seal("other".repeat(10), "session", { subject: "sub-1", login: "x" }, 600)}`;
  const response = await app.inject({ url: "/download/ougi.apk", headers: { cookie: forged } });
  assert.equal(response.statusCode, 302);
});

test("sign-in callback sets the session after Kaname confirms the account", async () => {
  const { app } = await setup();
  const flow = `ougi_flow=${seal(secret, "flow", { state: "st", nonce: "n", verifier: "v" }, 600)}`;
  const response = await app.inject({ url: "/api/auth/kaname/callback?code=c&state=st", headers: { cookie: flow } });
  assert.equal(response.statusCode, 302);
  assert.equal(response.headers.location, "/download");
  assert.match(String(response.headers["set-cookie"]), /ougi_session=/);
});

test("a suspended account gets no page, no APK and no services", async () => {
  const { app, sessionCookie } = await setup({ suspended: true });
  assert.equal((await app.inject({ url: "/download", headers: { cookie: sessionCookie } })).statusCode, 403);
  assert.equal((await app.inject({ url: "/api/releases/latest/apk", headers: { authorization: "Bearer good" } })).statusCode, 403);
  assert.equal((await app.inject({ url: "/api/me", headers: { authorization: "Bearer good" } })).statusCode, 403);
});

test("app token: services of the account, release and APK", async () => {
  const { app } = await setup();
  const auth = { authorization: "Bearer good" };
  const me = await app.inject({ url: "/api/me", headers: auth });
  assert.equal(me.statusCode, 200);
  assert.deepEqual(me.json(), {
    login: "andrey",
    services: [
      { id: "hibiki", title: "Hibiki", url: "https://hibiki.example.test/", state: "available" },
      { id: "tsudoi", title: "Tsudoi", url: null, state: "soon" },
      { id: "asobiba", title: "Asobiba", url: null, state: "soon" },
      { id: "douga", title: "Douga", url: null, state: "soon" },
    ],
  });
  const latest = await app.inject({ url: "/api/releases/latest", headers: auth });
  assert.deepEqual(latest.json(), { ...release, apk: "/api/releases/latest/apk" });
  const file = await app.inject({ url: "/api/releases/latest/apk", headers: auth });
  assert.deepEqual(file.rawPayload, apk);
});

test("an invalid app token is 401 token_invalid; services need a token, not a session", async () => {
  const { app, sessionCookie } = await setup();
  const bad = await app.inject({ url: "/api/releases/latest", headers: { authorization: "Bearer nope" } });
  assert.equal(bad.statusCode, 401);
  assert.equal(bad.json().code, "token_invalid");
  assert.equal((await app.inject({ url: "/api/me", headers: { cookie: sessionCookie } })).statusCode, 401);
  assert.equal((await app.inject({ url: "/api/releases/latest", headers: { cookie: sessionCookie } })).statusCode, 200);
});

test("no release in the image: 404 for the API, a message on the page", async () => {
  const { app, sessionCookie } = await setup({ withRelease: false });
  assert.equal((await app.inject({ url: "/api/releases/latest", headers: { authorization: "Bearer good" } })).statusCode, 404);
  const page = await app.inject({ url: "/download", headers: { cookie: sessionCookie } });
  assert.match(page.body, /ещё не выложена/);
});

test("public config tells the app where to sign in", async () => {
  const { app } = await setup();
  assert.deepEqual((await app.inject({ url: "/api/config" })).json(), { issuer: "https://id.example.test/realms/kaname", clientId: "ougi-app" });
});

test("logout needs the site origin", async () => {
  const { app, sessionCookie } = await setup();
  assert.equal((await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: sessionCookie } })).statusCode, 403);
  const ok = await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: sessionCookie, origin: "https://ougi.example.test" } });
  assert.equal(ok.statusCode, 303);
});
