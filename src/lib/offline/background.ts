import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { AppRegistry } from "react-native";
import { HEADLESS_TASK } from "ougi-downloads";
import { restoreSession, useAuth } from "@/lib/auth";
import { backgroundUpdate } from "@/lib/updates";
import { backgroundSync, downloadTask } from "./index";

export const SYNC_TASK = "ougi-offline-sync";

// Defined at module scope so the OS can run it without the UI (P04).
TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    if (!useAuth.getState().ready) await restoreSession();
    if (!useAuth.getState().token) return BackgroundTask.BackgroundTaskResult.Success;
    await backgroundSync(25_000);
    await backgroundUpdate().catch(() => undefined);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

// Started by the Android download job (Ougi 03, T04).
AppRegistry.registerHeadlessTask(HEADLESS_TASK, () => downloadTask);

export async function registerBackgroundSync() {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
  if (!(await TaskManager.isTaskRegisteredAsync(SYNC_TASK))) await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
  return true;
}
