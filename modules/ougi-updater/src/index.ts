import { Platform } from "react-native";
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";

export type InstallResult = "installed" | "confirm" | `failed:${string}`;

type Native = {
  versionCode(): number;
  installsSilently(): boolean;
  canRequestInstalls(): boolean;
  openInstallSettings(): void;
  hasPendingConfirmation(): boolean;
  confirm(): boolean;
  install(path: string, sha256: string): Promise<InstallResult>;
  addListener(event: "onInstallStatus", listener: (event: { status: InstallResult }) => void): EventSubscription;
};

/** Android only; iOS has no self-update channel (Ougi 02, T07). */
const native = Platform.OS === "android" ? requireOptionalNativeModule<Native>("OugiUpdater") : null;

export const updaterAvailable = native !== null;
export const installedVersionCode = (): number | null => native?.versionCode() ?? null;
/** Whether the system may install an update without asking; otherwise the owner confirms each one. */
export const installsSilently = (): boolean => native?.installsSilently() ?? false;
export const canRequestInstalls = (): boolean => native?.canRequestInstalls() ?? false;
export const openInstallSettings = () => native?.openInstallSettings();
export const hasPendingConfirmation = (): boolean => native?.hasPendingConfirmation() ?? false;
export const confirmInstall = (): boolean => native?.confirm() ?? false;
export async function installApk(path: string, sha256: string): Promise<InstallResult> {
  if (!native) return "failed:unsupported";
  return native.install(path, sha256);
}
export function onInstallStatus(listener: (status: InstallResult) => void): () => void {
  const subscription = native?.addListener("onInstallStatus", event => listener(event.status));
  return () => subscription?.remove();
}
