import { describe, expect, it } from "@jest/globals";
import { downloadStatus, type StatusInput } from "@/lib/offline/status";

const state = (patch: Partial<StatusInput>): StatusInput =>
  ({ phase: "idle", message: null, online: true, running: false, paused: false, queued: 5748, active: [], ...patch });
const files = [{ title: "A" }, { title: "B" }, { title: "C" }];

describe("downloadStatus", () => {
  it.each(["library", "playlists", "idle", "error"] as const)("a running queue offers only «Приостановить» while the library is in phase %s", phase => {
    expect(downloadStatus(state({ phase, running: true, active: files }))).toMatchObject({ text: "Скачиваем «A» и ещё 2", action: "pause" });
    expect(downloadStatus(state({ phase, running: true }))).toMatchObject({ text: "Продолжаем скачивание: 5748 файлов в очереди", action: "pause" });
  });

  it("the owner's pause is named and offers «Продолжить», also while its files are stopping", () => {
    for (const phase of ["idle", "library"] as const)
      expect(downloadStatus(state({ phase, paused: true, running: true, active: files }))).toMatchObject({ text: "На паузе: 5748 файлов в очереди", action: "resume" });
  });

  it("does not offer to start what cannot start now", () => {
    expect(downloadStatus(state({ phase: "library" }))).toMatchObject({ text: "Обновляем список медиатеки…", action: null });
    expect(downloadStatus(state({ phase: "waiting-wifi" }))).toMatchObject({ text: "Ждём Wi‑Fi: 5748 файлов в очереди", action: null, tone: "warn" });
    expect(downloadStatus(state({ phase: "offline", online: false, paused: true }))).toMatchObject({ action: null, tone: "warn" });
  });

  it("an error keeps its text and can be retried", () => {
    expect(downloadStatus(state({ phase: "error", message: "Недостаточно места" }))).toMatchObject({ text: "Недостаточно места", action: "resume", tone: "danger" });
  });

  it("files left without a queue can be started", () => {
    expect(downloadStatus(state({}))).toMatchObject({ text: "Не скачано: 5748 файлов в очереди", action: "resume" });
  });

  it("nothing queued", () => {
    expect(downloadStatus(state({ queued: 0, phase: "waiting-wifi" }))).toMatchObject({ text: "Всё скачано", action: null });
    expect(downloadStatus(state({ queued: 0, paused: true }))).toMatchObject({ text: "Всё скачано", action: null });
  });
});
