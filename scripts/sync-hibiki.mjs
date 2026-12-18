// Copies Hibiki's shared contracts and core logic into src/lib/hibiki/vendor.
// Ougi follows the server without API versions: rerun after a contract change in a paired task.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const hibiki = resolve(process.argv[2] ?? "../hibiki");
const out = resolve("src/lib/hibiki/vendor");
const files = {
  "contracts/index.ts": "packages/contracts/src/index.ts",
  "contracts/classification.ts": "packages/contracts/src/classification.ts",
  "core/queue.ts": "packages/core/src/queue.ts",
  "core/playlists.ts": "packages/core/src/playlists.ts",
};
for (const [target, source] of Object.entries(files)) {
  const text = readFileSync(join(hibiki, source), "utf8").replaceAll('"@hibiki/contracts"', '"../contracts"');
  mkdirSync(dirname(join(out, target)), { recursive: true });
  writeFileSync(join(out, target), `// Copied from hibiki/${source} by scripts/sync-hibiki.mjs. Do not edit.\n${text}`);
}
console.log(`Copied ${Object.keys(files).length} files from ${hibiki}`);
