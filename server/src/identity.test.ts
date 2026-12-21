import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { appTokenVerifier, IssuerUnavailable, TokenError } from "./identity.ts";

const issuer = "https://id.example.test/realms/kaname";

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const verify = appTokenVerifier({ issuer, audience: "ougi", appClientId: "ougi-app", keys: async () => createLocalJWKSet({ keys: [jwk] }) });
  const sign = (claims: Record<string, unknown>, key = privateKey, expires = "5m", audience: string[] = ["ougi", "hibiki"]) =>
    new SignJWT({ azp: "ougi-app", preferred_username: "andrey", ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(issuer).setAudience(audience)
      .setSubject("sub-1").setIssuedAt().setExpirationTime(expires).sign(key);
  return { verify, sign };
}

test("accepts the app token of client ougi-app with audience ougi", async () => {
  const { verify, sign } = await setup();
  assert.deepEqual(await verify(await sign({})), { subject: "sub-1", login: "andrey" });
});

test("rejects a foreign key, audience, client and an expired token", async () => {
  const { verify, sign } = await setup();
  const foreign = (await generateKeyPair("RS256")).privateKey;
  await assert.rejects(verify(await sign({}, foreign)), TokenError);
  await assert.rejects(verify(await sign({ azp: "hibiki" })), TokenError);
  await assert.rejects(verify(await new SignJWT({ azp: "ougi-app" }).setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer).setAudience("ougi").setSubject("s").setExpirationTime("5m").sign(new Uint8Array(32))), TokenError);
  await assert.rejects(verify(await sign({}, undefined, "5m", ["hibiki"])), TokenError);
  await assert.rejects(verify(await sign({}, undefined, "-1m")), TokenError);
});

test("an unreachable Kaname is an outage, not an invalid token", async () => {
  const { sign } = await setup();
  const down = appTokenVerifier({ issuer, audience: "ougi", appClientId: "ougi-app",
    keys: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(down(await sign({})), IssuerUnavailable);
});
