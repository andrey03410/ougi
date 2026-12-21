import { readConfig } from "./config.ts";
import { keycloakIdentity } from "./identity.ts";
import { kanameDirectory } from "./kaname.ts";
import { makeApp } from "./app.ts";

const config = readConfig();
const app = await makeApp({ config, identity: keycloakIdentity(config), account: kanameDirectory(config.kanameUrl, config.kanameToken) });
await app.listen({ port: config.port, host: config.host });
console.log(JSON.stringify({ event: "listening", port: config.port }));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
