// release.json for the Ougi site (T04): node release-manifest.mjs <apk> <versionCode> <version>
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

const [apk, versionCode, version] = process.argv.slice(2);
if (!apk || !versionCode || !version) throw new Error("usage: release-manifest.mjs <apk> <versionCode> <version>");
const policy = JSON.parse(readFileSync(new URL("../server/release-policy.json", import.meta.url), "utf8"));
const code = Number(versionCode);
process.stdout.write(`${JSON.stringify({
  versionCode: code,
  versionName: `${version} (${code})`,
  sha256: createHash("sha256").update(readFileSync(apk)).digest("hex"),
  size: statSync(apk).size,
  publishedAt: new Date().toISOString(),
  minVersionCode: Math.min(policy.minVersionCode, code),
}, null, 2)}\n`);
