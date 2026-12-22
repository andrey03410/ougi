import { Platform } from "react-native";
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";

/** pause: «Приостановить» or a stop by the owner in the system; stopped: the system stopped it and will start it again. */
export type SessionEvent = "pause" | "stopped";

type Native = {
  start(wifiOnly: boolean): Promise<boolean>;
  update(text: string, progress: number): Promise<void>;
  stop(): Promise<void>;
  askNotifications(): void;
  sha256(path: string): Promise<string>;
  addListener(event: "onSession", listener: (event: { event: SessionEvent }) => void): EventSubscription;
};

/** Android only: iOS has no job that keeps a download queue running (Ougi 03, T05). */
const native = Platform.OS === "android" ? requireOptionalNativeModule<Native>("OugiDownloads") : null;

export const HEADLESS_TASK = "OugiDownloads";
/** Holds the process for the queue; false when the system refuses, e.g. the app is not on the screen. */
export const startBackgroundDownloads = async (wifiOnly: boolean): Promise<boolean> => (await native?.start(wifiOnly)) ?? false;
/** Notification text and percent; a negative percent shows an endless bar. */
export const updateBackgroundDownloads = async (text: string, progress: number) => native?.update(text, Math.round(progress));
export const stopBackgroundDownloads = async () => native?.stop();
export const askNotifications = () => native?.askNotifications();
/** SHA-256 of a file in hex; null where the module is absent. */
export const fileSha256 = async (path: string): Promise<string | null> => (await native?.sha256(path)) ?? null;
export function onBackgroundDownloads(listener: (event: SessionEvent) => void) {
  native?.addListener("onSession", event => listener(event.event));
}
