import * as oidc from "openid-client";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Config } from "./config.ts";

export type Person = { subject: string; login: string };
export type Flow = { state: string; nonce: string; verifier: string };
export class TokenError extends Error {}
/** Kaname's keys cannot be fetched: an outage, not a bad token (503, the app keeps its token). */
export class IssuerUnavailable extends Error {}

// jose errors about the token itself; a key-set timeout or a broken key set is an outage.
const issuerTrouble = new Set(["ERR_JWKS_TIMEOUT", "ERR_JWKS_INVALID"]);

/** Sign-in of the site (client `ougi`) and verification of app tokens (client `ougi-app`). */
export type Identity = {
  start(redirectUri: string): Promise<{ url: string; flow: Flow }>;
  finish(callbackUrl: URL, flow: Flow): Promise<Person>;
  endSessionUrl(postLogoutRedirect: string): Promise<string | null>;
  verifyAppToken(token: string): Promise<Person>;
};

export function appTokenVerifier(options: { issuer: string; audience: string; appClientId: string; keys: () => Promise<JWTVerifyGetKey> }) {
  return async (token: string): Promise<Person> => {
    try {
      const { payload } = await jwtVerify(token, await options.keys(), {
        issuer: options.issuer, audience: options.audience, algorithms: ["RS256", "ES256", "PS256"], requiredClaims: ["exp", "sub"],
      });
      if (payload.azp !== options.appClientId) throw new TokenError("Токен выдан другому приложению");
      if (!payload.sub) throw new TokenError("В токене нет subject");
      const login = typeof payload.preferred_username === "string" ? payload.preferred_username : payload.sub;
      return { subject: payload.sub, login };
    } catch (error) {
      if (error instanceof TokenError) throw error;
      const code = (error as { code?: unknown }).code;
      if (typeof code === "string" && code.startsWith("ERR_J") && !issuerTrouble.has(code))
        throw new TokenError("Токен недействителен или истёк");
      throw new IssuerUnavailable("Kaname сейчас недоступен");
    }
  };
}

function loopback(url: URL) {
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

export function keycloakIdentity(config: Config): Identity {
  let discovered: Promise<oidc.Configuration> | undefined;
  const discovery = () => (discovered ??= oidc.discovery(
    new URL(config.issuer), config.clientId, config.clientSecret, undefined,
    { execute: loopback(new URL(config.issuer)) ? [oidc.allowInsecureRequests] : [], timeout: 6 },
  ).catch(error => { discovered = undefined; throw error; }));
  let keySet: JWTVerifyGetKey | undefined;
  const keys = async () => {
    if (keySet) return keySet;
    const jwksUri = (await discovery()).serverMetadata().jwks_uri;
    if (!jwksUri) throw new IssuerUnavailable("Издатель не публикует ключи");
    keySet = createRemoteJWKSet(new URL(jwksUri));
    return keySet;
  };
  return {
    async start(redirectUri) {
      const verifier = oidc.randomPKCECodeVerifier();
      const flow = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier };
      const url = oidc.buildAuthorizationUrl(await discovery(), {
        redirect_uri: redirectUri, scope: "openid profile", response_type: "code",
        state: flow.state, nonce: flow.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: "S256",
      });
      return { url: url.href, flow };
    },
    async finish(callbackUrl, flow) {
      const result = await oidc.authorizationCodeGrant(await discovery(), callbackUrl, {
        expectedState: flow.state, expectedNonce: flow.nonce, pkceCodeVerifier: flow.verifier, idTokenExpected: true,
      });
      const claims = result.claims();
      if (!claims?.sub) throw new TokenError("Вход не вернул subject");
      return { subject: claims.sub, login: typeof claims.preferred_username === "string" ? claims.preferred_username : claims.sub };
    },
    async endSessionUrl(postLogoutRedirect) {
      try {
        const handler = await discovery();
        if (!handler.serverMetadata().end_session_endpoint) return null;
        return oidc.buildEndSessionUrl(handler, { client_id: config.clientId, post_logout_redirect_uri: postLogoutRedirect }).href;
      } catch {
        return null;
      }
    },
    verifyAppToken: appTokenVerifier({ issuer: config.issuer, audience: "ougi", appClientId: config.appClientId, keys }),
  };
}
