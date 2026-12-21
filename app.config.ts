/// <reference types="node" />
import { execSync } from "node:child_process";
import type { ConfigContext, ExpoConfig } from "expo/config";

/** Monotonic Android versionCode: CI sets OUGI_VERSION_CODE, otherwise the commit count. */
function versionCode(): number {
  const configured = Number(process.env.OUGI_VERSION_CODE);
  if (Number.isInteger(configured) && configured > 0) return configured;
  try {
    return Number(execSync("git rev-list --count HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()) || 1;
  } catch {
    return 1;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  android: {
    ...config.android,
    versionCode: versionCode(),
    // Self-update (task 02, T07): install the downloaded APK, silently where Android allows.
    permissions: [...(config.android?.permissions ?? []), "REQUEST_INSTALL_PACKAGES", "UPDATE_PACKAGES_WITHOUT_USER_ACTION"],
  },
  plugins: [...(config.plugins ?? []), "./plugins/with-release-signing"],
});
