import * as DocumentPicker from "expo-document-picker";
import { Check, Film } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto, JobDto, SourceDto } from "@/lib/hibiki/contracts";
import { formatDuration } from "@/lib/format";
import { Button, Card, Segmented, Text } from "@/ui/primitives";
import { colors, radius, space } from "@/ui/theme";
import { DonorPickerSheet } from "./donor-picker";
import { runGuarded } from "./external-use";
import { acknowledgedPath, donorVideoFiles, itemExternalUses, offeredStreams } from "./item-model";
import { invalidateLibrary, setItemCache } from "./queries";

/** Visual jobs in progress per record: returning to the screen keeps following them (site: sessionStorage). */
const runningJobs = new Map<string, string>();

function sourceName(source: SourceDto, index: number) {
  return `Файл ${index + 1} · ${source.mime ?? "Локальный файл"}`;
}

type Picked = { uri: string; name: string; mimeType?: string };

/** Port of VisualEditor.tsx: attach a clip from the library or a file, or return to the original. */
export function VisualEditor({ item, readOnly, onChanged }: { item: ItemDto; readOnly: boolean; onChanged: () => void }) {
  const path = `/items/${encodeURIComponent(item.id)}`;
  const [updated, setUpdated] = useState(item);
  const current = (item.visualRevision ?? 0) > (updated.visualRevision ?? 0) ? item : updated;
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"library" | "file">("library");
  const [donor, setDonor] = useState<ItemDto>();
  const [donorTitle, setDonorTitle] = useState("");
  const [picking, setPicking] = useState(false);
  const [visualSourceId, setVisualSourceId] = useState("");
  const [streamIndex, setStreamIndex] = useState("");
  const [reportedStreams, setReportedStreams] = useState<NonNullable<SourceDto["videoStreams"]>>([]);
  const [soundId, setSoundId] = useState("");
  const [file, setFile] = useState<Picked>();
  const [jobId, setJobId] = useState(() => runningJobs.get(item.id) ?? "");
  const [pollAttempt, setPollAttempt] = useState(0);
  const [pollError, setPollError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const soundFiles = current.sources.filter(s => !s.shared && s.provider === "local" && s.status !== "unavailable" &&
    (s.hasAudio ?? s.mime?.startsWith("audio/")));
  const assignedSound = soundFiles.find(s => s.id === (current.visual?.soundSourceId ?? current.preferredSourceId)) ?? soundFiles[0];
  const donorSources = donorVideoFiles(donor?.sources ?? []);
  const donorSource = donorSources.find(source => source.id === visualSourceId) ?? donorSources[0];
  const streams = mode === "library" && donorSource?.videoStreams?.length ? donorSource.videoStreams : reportedStreams;
  const chooseStream = streams.length > 1;
  const locked = busy || !!jobId;
  const changed = useRef(onChanged);
  changed.current = onChanged;

  function showFailure(message: string) {
    const choices = offeredStreams(message);
    if (choices.length) {
      setReportedStreams(choices);
      setError("В файле несколько видеопотоков. Выберите поток и прикрепите клип.");
    } else setError(message);
  }

  async function chooseDonor(id: string, title: string) {
    setDonor(undefined); setDonorTitle(title); setVisualSourceId(""); setStreamIndex(""); setReportedStreams([]); setError("");
    try {
      setDonor(await api<ItemDto>(`/items/${encodeURIComponent(id)}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    const clear = () => { runningJobs.delete(item.id); setJobId(""); };
    async function poll() {
      try {
        const job = await api<JobDto>(`/jobs/${encodeURIComponent(jobId)}`, "GET", undefined, signal);
        if (signal.aborted) return;
        if (job.state === "failed" || job.state === "cancelled") {
          clear();
          showFailure(job.error || "Подготовка видеоряда остановлена.");
        } else if (job.state === "done") {
          const row = await api<ItemDto>(path, "GET", undefined, signal);
          if (signal.aborted) return;
          setUpdated(row);
          setItemCache(row);
          clear();
          setFile(undefined);
          setNotice("Клип обновлён.");
          setEditing(false);
          invalidateLibrary();
          changed.current();
        } else timer = setTimeout(poll, 900);
      } catch (failure) {
        if (!signal.aborted) { setError((failure as Error).message); setPollError(true); }
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, path, pollAttempt]);

  async function pickFile() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["video/*", "application/octet-stream"], copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setFile({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType });
    setReportedStreams([]); setStreamIndex(""); setError("");
  }

  async function save(remove = false) {
    if (locked) return;
    setBusy(true);
    setError("");
    setNotice("");
    const expectedRevision = current.visualRevision ?? current.visual?.revision ?? 0;
    const soundSourceId = soundId || assignedSound?.id;
    const known = itemExternalUses(current);
    const ack = (acknowledged: boolean) => acknowledged ? { acknowledgeExternalUse: true } : {};
    const title = "Песня используется в других сервисах";
    try {
      if (remove) {
        const done = await runGuarded(acknowledged => api(path + "/visual", "DELETE", { expectedRevision, ...ack(acknowledged) }), known, title, "Изменить всё равно");
        if (done === undefined) return;
        const row = await api<ItemDto>(path);
        setUpdated(row);
        setItemCache(row);
        setEditing(false);
        setNotice("Оригинал восстановлен.");
        invalidateLibrary();
        onChanged();
        return;
      }
      let job: JobDto | undefined;
      if (mode === "file") {
        if (!file) return;
        const form = new FormData();
        form.append("file", { uri: file.uri, name: file.name, type: file.mimeType ?? "video/mp4" } as unknown as Blob);
        const query = new URLSearchParams({ expectedRevision: String(expectedRevision) });
        if (streamIndex) query.set("videoStreamIndex", streamIndex);
        if (soundSourceId) query.set("soundSourceId", soundSourceId);
        job = await runGuarded(acknowledged => api<JobDto>(acknowledgedPath(path + "/visual/upload?" + query.toString(), acknowledged), "POST", form),
          known, title, "Изменить всё равно");
      } else {
        const options = { expectedRevision, soundSourceId, ...(streamIndex && { videoStreamIndex: Number(streamIndex) }) };
        job = await runGuarded(acknowledged => api<JobDto>(path + "/visual/prepare", "POST",
          { ...options, visualSourceId: donorSource?.id, ...ack(acknowledged) }), known, title, "Изменить всё равно");
      }
      if (!job) return;
      runningJobs.set(item.id, job.id);
      setJobId(job.id);
      setPollError(false);
    } catch (failure) {
      showFailure((failure as Error).message);
      void api<ItemDto>(path).then(setUpdated).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const borrowedOnly = !!item.shared && item.sources.every(source => source.shared);
  if (borrowedOnly) return <Text variant="small">Видеоряд доступен только для своих записей.</Text>;
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Film size={18} color={colors.accent} />
        <Text variant="heading">Видеоряд</Text>
      </View>
      <Text variant="small">Звук · {assignedSound ? sourceName(assignedSound, soundFiles.indexOf(assignedSound)) : "Нужен свой файл со звуком"}</Text>
      <Text variant="small">Видеоряд · {current.visual ? `Клип · ${formatDuration(current.visual.duration)}` : current.kind === "video" ? "Исходное видео" : "Обложка записи"}</Text>
      {readOnly ? <Text variant="small">Нет сети — изменения недоступны.</Text> : null}
      {!readOnly && !editing && (soundFiles.length > 0 || current.visual) ? (
        <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
          <Button compact label={current.visual ? "Заменить клип" : "Добавить клип"} disabled={locked || !soundFiles.length}
            onPress={() => { setEditing(true); setNotice(""); setReportedStreams([]); setStreamIndex(""); }} />
          {current.visual ? <Button compact label="Вернуть оригинал" disabled={locked} onPress={() => void save(true)} /> : null}
        </View>
      ) : null}
      {!readOnly && editing ? (
        <View style={{ gap: space.md, opacity: locked ? 0.6 : 1 }} pointerEvents={locked ? "none" : "auto"}>
          <Text variant="caption">ПРИКРЕПИТЬ ВИДЕОРЯД</Text>
          {soundFiles.length > 1 ? (
            <Choice label="Источник звука" value={soundId || assignedSound?.id || ""} onChange={setSoundId}
              options={soundFiles.map((s, i) => ({ value: s.id, label: sourceName(s, i) }))} />
          ) : null}
          <View style={{ gap: space.xs }}>
            <Text variant="caption">ОТКУДА ВЗЯТЬ ВИДЕОРЯД</Text>
            <Segmented value={mode} onChange={value => { setMode(value); setReportedStreams([]); setStreamIndex(""); }}
              options={[{ value: "library", label: "Из моей медиатеки" }, { value: "file", label: "Загрузить файл" }]} />
          </View>
          {mode === "file" ? (
            <View style={{ gap: space.xs }}>
              <Text variant="small" numberOfLines={2}>{file ? file.name : "Видеофайл с телефона"}</Text>
              <Button compact label={file ? "Другой файл" : "Выбрать видеофайл"} onPress={() => void pickFile()} style={{ alignSelf: "flex-start" }} />
            </View>
          ) : (
            <View style={{ gap: space.xs }}>
              <Text variant="caption">ЗАПИСЬ С ВИДЕОРЯДОМ</Text>
              <Button compact label={donorTitle || "Выберите запись"} onPress={() => setPicking(true)} style={{ alignSelf: "flex-start" }} />
              {donor && !donorSources.length ? <Text variant="small">У этой записи нет своего видеофайла. Выберите другую запись.</Text> : null}
              {donorSources.length > 1 ? (
                <Choice label="Видеофайл записи" value={visualSourceId || donorSources[0]!.id}
                  onChange={value => { setVisualSourceId(value); setStreamIndex(""); setReportedStreams([]); }}
                  options={donorSources.map((s, i) => ({ value: s.id, label: sourceName(s, i) }))} />
              ) : null}
            </View>
          )}
          {chooseStream ? (
            <Choice label="Видеопоток" value={streamIndex} onChange={setStreamIndex}
              options={streams.map(({ index, codec }) => ({ value: String(index), label: `${index} · ${codec}` }))} />
          ) : null}
          <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
            <Button compact kind="primary" label="Прикрепить клип"
              disabled={(chooseStream && !/^\d+$/.test(streamIndex)) || (mode === "file" ? !file : !donorSources.length)}
              onPress={() => void save()} />
            <Button compact label="Отмена" onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : null}
      {locked || notice ? <Text variant="small">{locked ? "Готовим видеоряд…" : notice}</Text> : null}
      {error ? (
        <View style={{ gap: space.xs }}>
          <Text variant="small" style={{ color: colors.danger }}>{error}</Text>
          {pollError && jobId ? <Button compact label="Проверить ещё раз" style={{ alignSelf: "flex-start" }}
            onPress={() => { setError(""); setPollError(false); setPollAttempt(n => n + 1); }} /> : null}
        </View>
      ) : null}
      <DonorPickerSheet visible={picking} onClose={() => setPicking(false)} excludeId={item.id}
        onPick={picked => void chooseDonor(picked.id, picked.title)} />
    </Card>
  );
}

/** A native stand-in for <select>: a short list of options with a check. */
function Choice({ label, value, options, onChange }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption">{label.toUpperCase()}</Text>
      <View style={{ borderRadius: radius.md, backgroundColor: colors.s1, overflow: "hidden" }}>
        {options.map(option => {
          const on = option.value === value;
          return (
            <Pressable key={option.value} onPress={() => onChange(option.value)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={({ pressed }) => [{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md },
                pressed && { backgroundColor: colors.s2 }]}>
              <Text variant="body" numberOfLines={1} style={{ flex: 1, color: on ? colors.accent : colors.text }}>{option.label}</Text>
              {on ? <Check size={16} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
