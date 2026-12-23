import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";
import { create } from "zustand";
import {
  canRequestInstalls, confirmInstall, hasPendingConfirmation, installApk, installedVersionCode, installsSilently,
  onInstallStatus, openInstallSettings, updaterAvailable,
} from "ougi-updater";
import { authHeaders } from "./api";
import { refreshTokens, useAuth } from "./auth";
import { getOugiUrl } from "./config";
import { downloadNetworkAllowed, useOffline } from "./offline";
import { usePlayer } from "./player";

/** Release of the Ougi site (Ougi 02, T04). */
export type Release = {
  versionCode: number; versionName: string; sha256: string; size: number; publishedAt: string; minVersionCode: number; apk: string;
};
export type UpdatePhase = "idle" | "checking" | "current" | "downloading" | "ready" | "installing" | "confirm" | "waiting-network" | "error" | "unsupported";

type UpdateState = {
  phase: UpdatePhase;
  installed: number | null;
  latest: Release | null;
  /** The site requires a newer build than this one (minVersionCode). */
  required: boolean;
  progress: number;
  message: string | null;
  checkedAt: number | null;
  /** Android has not yet allowed Ougi to install apps («Установка из этого источника»): asked once. */
  needsPermission: boolean;
};

export const useUpdates = create<UpdateState>(() => ({
  phase: updaterAvailable ? "idle" : "unsupported",
  installed: installedVersionCode(),
  latest: null,
  required: false,
  progress: 0,
  message: null,
  checkedAt: null,
  needsPermission: false,
}));

const CHECK_EVERY_MS = 60 * 60 * 1000;
const folder = () => new Directory(Paths.cache, "updates");
const apkFile = (release: Release) => new File(folder(), `ougi-${release.versionCode}.apk`);

/** A downloaded build waits for a quiet moment, or for the owner where the system never installs silently. */
const downloaded = (): UpdatePhase => (installsSilently() ? "ready" : "confirm");

let running: Promise<void> | null = null;
/** Why the last install failed: a check in between must not hide it. */
let installError: string | null = null;
/** The build Android was last asked to confirm: its window is of no use for a newer one. */
let askedFor: number | null = null;

async function latestRelease(retried = false): Promise<Release | null> {
  const response = await fetch(`${getOugiUrl()}/api/releases/latest`, { headers: authHeaders(), signal: AbortSignal.timeout(15_000) });
  if (response.status === 401 && !retried && (await refreshTokens())) return latestRelease(true);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Сайт Ougi не ответил (${response.status})`);
  return (await response.json()) as Release;
}

function removeOldFiles(keep?: File) {
  try {
    const dir = folder();
    if (!dir.exists) return;
    for (const entry of dir.list()) if (entry instanceof File && entry.uri !== keep?.uri) entry.delete();
  } catch { /* cache cleanup only */ }
}

/** Looks for a newer build and downloads it (network rule of downloads). Does not install. */
export function checkForUpdates(force = false): Promise<void> {
  if (!updaterAvailable || !useAuth.getState().token) return Promise.resolve();
  const { checkedAt, phase } = useUpdates.getState();
  if (!force && checkedAt && Date.now() - checkedAt < CHECK_EVERY_MS && phase !== "error" && phase !== "waiting-network") return Promise.resolve();
  running ??= (async () => {
    const installed = installedVersionCode();
    useUpdates.setState({ phase: "checking", message: null, installed });
    try {
      const latest = await latestRelease();
      const now = Date.now();
      if (!latest || !installed || latest.versionCode <= installed) {
        removeOldFiles();
        useUpdates.setState({ phase: "current", latest, required: false, checkedAt: now });
        return;
      }
      const required = latest.minVersionCode > installed;
      useUpdates.setState({ latest, required, checkedAt: now });
      const file = apkFile(latest);
      if (file.exists && file.size === latest.size) {
        useUpdates.setState({ phase: downloaded(), message: installError });
        return;
      }
      // A required update is fetched on any network: without it the services do not work.
      if (!downloadNetworkAllowed() && !required) {
        useUpdates.setState({ phase: "waiting-network" });
        return;
      }
      removeOldFiles();
      const dir = folder();
      if (!dir.exists) dir.create({ intermediates: true });
      const part = new File(dir, `ougi-${latest.versionCode}.part`);
      if (part.exists) part.delete();
      useUpdates.setState({ phase: "downloading", progress: 0 });
      const result = await File.downloadFileAsync(`${getOugiUrl()}${latest.apk}`, part, {
        headers: authHeaders(),
        idempotent: true,
        onProgress: ({ bytesWritten }) => useUpdates.setState({ progress: Math.min(1, bytesWritten / latest.size) }),
      });
      if (result.size !== latest.size) {
        result.delete();
        throw new Error("Сборка скачалась не полностью");
      }
      result.move(file);
      useUpdates.setState({ phase: downloaded(), progress: 1 });
    } catch (error) {
      // Without the network the build that is already here can still be installed.
      if (phase === "ready" || phase === "confirm") useUpdates.setState({ phase, message: installError, checkedAt: Date.now() });
      else useUpdates.setState({ phase: "error", message: error instanceof Error ? error.message : String(error), checkedAt: Date.now() });
    }
  })().finally(() => { running = null; });
  return running;
}

/**
 * Installs the downloaded build. Automatic installs wait until nothing plays: the update
 * restarts the app. On Android 12+ the system installs without asking when it allows it,
 * otherwise the owner confirms (`confirmUpdate`).
 */
export async function installUpdate(byOwner = false): Promise<void> {
  const { phase, latest } = useUpdates.getState();
  if (!latest || (phase !== "ready" && phase !== "confirm" && phase !== "error")) return;
  // The update restarts the app: not while music plays or files are being downloaded.
  if (!byOwner && (usePlayer.getState().playing || useOffline.getState().active.length > 0)) return;
  const file = apkFile(latest);
  if (!file.exists) return void checkForUpdates(true);
  if (!canRequestInstalls()) {
    useUpdates.setState({ phase: "ready", needsPermission: true });
    if (byOwner) openInstallSettings();
    return;
  }
  useUpdates.setState({ phase: "installing", message: null, needsPermission: false });
  installError = null;
  askedFor = latest.versionCode;
  const result = await installApk(file.uri, latest.sha256);
  if (result === "confirm") useUpdates.setState({ phase: "confirm" });
  else if (result.startsWith("failed:")) {
    if (result === "failed:checksum") file.delete();
    failed(result);
  }
  if (result === "confirm" && byOwner && AppState.currentState === "active") confirmInstall();
}

function failed(status: string) {
  // «Cancel» in the system's window is not an error: the update keeps waiting.
  if (/user rejected/i.test(status)) useUpdates.setState({ phase: "confirm", message: null });
  else {
    installError = `Не удалось установить: ${status.slice(7)}`;
    useUpdates.setState({ phase: "error", message: installError });
  }
}

/** Asks Android for its confirmation window, or shows the one it has already asked for. */
export function confirmUpdate() {
  if (hasPendingConfirmation() && askedFor === useUpdates.getState().latest?.versionCode) confirmInstall();
  else void installUpdate(true);
}

export { openInstallSettings };

let started = false;
/** Checks on start and on return to the app; installs when the app goes to the background. */
export function startUpdates() {
  if (started || !updaterAvailable) return;
  started = true;
  onInstallStatus(status => {
    if (status === "confirm") useUpdates.setState({ phase: "confirm" });
    else if (status.startsWith("failed:")) failed(status);
  });
  void checkForUpdates();
  AppState.addEventListener("change", state => {
    if (state === "active") {
      const { needsPermission, phase } = useUpdates.getState();
      if (needsPermission && canRequestInstalls()) useUpdates.setState({ needsPermission: false, phase: phase === "ready" ? downloaded() : phase });
      void checkForUpdates();
    }
    else if (state === "background" && useUpdates.getState().phase === "ready") void installUpdate();
  });
}

/** One-shot work for the OS background task. */
export async function backgroundUpdate() {
  if (!updaterAvailable) return;
  await checkForUpdates();
  if (useUpdates.getState().phase === "ready") await installUpdate();
}
