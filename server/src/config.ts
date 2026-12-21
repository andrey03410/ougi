import { z } from "zod";

const origin = z.string().url().transform(value => new URL(value)).refine(
  url => !url.username && !url.password && !url.search && !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))),
  "Expected an https origin (http only on loopback)",
);
const internal = z.string().url().transform(value => new URL(value));
const secret = z.string().min(32).refine(value => value === value.trim() && !/\s/.test(value), "Invalid secret");

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default("0.0.0.0"),
  OUGI_PUBLIC_URL: origin,
  OUGI_SESSION_SECRET: secret,
  OUGI_RELEASE_DIR: z.string().default(new URL("../release", import.meta.url).pathname),
  KANAME_OIDC_ISSUER: z.string().url().transform(value => value.replace(/\/+$/, "")),
  KANAME_OIDC_CLIENT_ID: z.string().min(1).default("ougi"),
  KANAME_OIDC_CLIENT_SECRET: z.string().min(1),
  KANAME_APP_CLIENT_ID: z.string().min(1).default("ougi-app"),
  KANAME_URL: internal,
  KANAME_SERVICE_TOKEN: secret,
});

export type Config = {
  port: number;
  host: string;
  publicUrl: string;
  secure: boolean;
  sessionSecret: string;
  releaseDir: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  appClientId: string;
  kanameUrl: string;
  kanameToken: string;
};

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.parse(env);
  if (parsed.OUGI_PUBLIC_URL.pathname !== "/") throw new Error("OUGI_PUBLIC_URL must be an origin");
  return {
    port: parsed.PORT,
    host: parsed.HOST,
    publicUrl: parsed.OUGI_PUBLIC_URL.origin,
    secure: parsed.OUGI_PUBLIC_URL.protocol === "https:",
    sessionSecret: parsed.OUGI_SESSION_SECRET,
    releaseDir: parsed.OUGI_RELEASE_DIR,
    issuer: parsed.KANAME_OIDC_ISSUER,
    clientId: parsed.KANAME_OIDC_CLIENT_ID,
    clientSecret: parsed.KANAME_OIDC_CLIENT_SECRET,
    appClientId: parsed.KANAME_APP_CLIENT_ID,
    kanameUrl: parsed.KANAME_URL.href.replace(/\/+$/, ""),
    kanameToken: parsed.KANAME_SERVICE_TOKEN,
  };
}
