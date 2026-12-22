import { type AudioPlaylist, type AudioSource, createAudioPlaylist, requestNotificationPermissionsAsync, setAudioModeAsync } from "expo-audio";
import * as Crypto from "expo-crypto";
import { AppState } from "react-native";
import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { authHeaders } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import type { ItemDto, RepeatMode } from "@/lib/hibiki/contracts";
import { shuffle as shuffleIds } from "@/lib/hibiki/vendor/core/queue";
import { cacheAfterPlay, cachedAudio, filesFor, localCopy, useOffline, type OfflineItem } from "@/lib/offline";
import { recordListening } from "./history";

/** One position of the queue: enough to play and show a record online or offline. */
export type PlayEntry = {
  id: string;
  title: string;
  subtitle: string;
  kind: "audio" | "video";
  duration: number | null;
  /** Server path of the cover; a local copy wins when present. */
  artwork: string | null;
  /** Server path of the sound; null for YouTube-only and borrowed records without own files. */
  audioUrl: string | null;
  /** Server path of a picture track: the video file itself or the song's visual track. */
  videoUrl: string | null;
  youtubeId: string | null;
  favorite?: boolean;
};

export function entryFromItem(item: ItemDto): PlayEntry {
  const own = item.sources.find(s => s.id === item.preferredSourceId && s.fileId) ?? item.sources.find(s => s.provider === "local" && s.fileId && s.status !== "unavailable");
  const youtube = item.sources.find(s => s.provider === "youtube" && s.externalId);
  const offline = useOffline.getState().snapshot[item.id];
  // The offline snapshot knows the files; a record without its own file still plays from YouTube online.
  if (offline) {
    const entry = { ...entryFromOffline(offline), favorite: item.favorite };
    return entry.audioUrl || own ? entry : { ...entry, youtubeId: youtube?.externalId ?? null, artwork: entry.artwork ?? youtube?.thumbnail ?? null };
  }
  const tags = item.tags.filter(t => t.group === "artist" || t.group === "source").map(t => t.name);
  const video = own?.mime?.startsWith("video/") ? (own.streamUrl ?? `/files/${own.fileId}`) : null;
  return {
    id: item.id, title: item.title, subtitle: tags.slice(0, 2).join(" · "), kind: item.kind, duration: item.duration,
    artwork: own ? `/api/items/${encodeURIComponent(item.id)}/artwork` : youtube?.thumbnail ?? null,
    audioUrl: own ? (own.audioStreamUrl ?? own.streamUrl ?? `/files/${own.fileId}`) : null,
    videoUrl: video, youtubeId: !own && youtube?.externalId ? youtube.externalId : null, favorite: item.favorite,
  };
}

export function entryFromOffline(item: OfflineItem): PlayEntry {
  const p = item.preferred;
  const subtitle = [...item.artists, ...item.sourcePath.slice(-1)].slice(0, 2).join(" · ");
  const video = p?.kind === "video" ? p.url ?? `/files/${p.fileId}` : item.visual ? `/files/${item.visual.fileId}` : null;
  return {
    id: item.id, title: item.title, subtitle, kind: item.kind, duration: item.duration, artwork: item.artworkPath,
    audioUrl: p ? (p.kind === "video" && p.audio ? p.audio.url : p.url ?? `/files/${p.fileId}`) : null,
    videoUrl: video, youtubeId: null, favorite: item.favorite,
  };
}

// ---------------------------------------------------------------- state

type PlayerState = {
  entries: PlayEntry[];
  /** Order before shuffling, to return to it (site feature 32). */
  original: string[] | null;
  index: number;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  repeat: RepeatMode;
  shuffle: boolean;
  playlistId: string | null;
  /** Where the current sound comes from. */
  origin: "local" | "cache" | "network" | null;
  error: string | null;
  /** A YouTube record is shown by the full player while the sound engine waits. */
  youtube: boolean;
};

export const usePlayer = create<PlayerState>(() => ({
  entries: [], original: null, index: -1, playing: false, buffering: false, position: 0, duration: 0,
  repeat: "off", shuffle: false, playlistId: null, origin: null, error: null, youtube: false,
}));

export function useCurrent(): PlayEntry | undefined {
  return usePlayer(s => s.entries[s.index]);
}

// ---------------------------------------------------------------- engine

let engine: AudioPlaylist | null = null;
/** Queue index of every engine track; YouTube-only entries have no engine track. */
let engineMap: number[] = [];
/** The source URI loaded at each engine position, to swap single tracks when downloads change. */
let engineUris: string[] = [];
let started = false;
/** Playback was asked for, though the engine may not have reported it yet: such a queue must not be rebuilt paused. */
let playIntent = false;
/** The set of playable tracks changed while one was playing: the queue is rebuilt on the next «Играть».
 *  Not on a pause: that would cancel the return of the sound after a call. */
let rebuildPending = false;

function play() {
  playIntent = true;
  engine!.play();
}

function stopEngine() {
  playIntent = false;
  engine?.pause();
}

function sourceOf(entry: PlayEntry): { source: AudioSource; origin: PlayerState["origin"] } | null {
  const copy = localCopy(entry.id);
  if (copy?.audio) return { source: { uri: copy.audio, name: entry.title }, origin: "local" };
  const item = useOffline.getState().snapshot[entry.id];
  const audioKey = item ? filesFor(item, false).find(f => f.role === "audio")?.key : undefined;
  const cachedUri = cachedAudio(entry.id, audioKey);
  if (cachedUri) return { source: { uri: cachedUri, name: entry.title }, origin: "cache" };
  // Offline a network source can only fail, and a failed source stops the whole Android queue.
  if (!entry.audioUrl || !useOffline.getState().online) return null;
  return { source: { uri: absoluteUrl(entry.audioUrl), headers: authHeaders(), name: entry.title }, origin: "network" };
}

function lockMetadata(entry: PlayEntry) {
  const artwork = localCopy(entry.id)?.artwork;
  return { title: entry.title, artist: entry.subtitle || "Hibiki", albumTitle: "Ougi", ...(artwork ? { artworkUrl: artwork } : {}) };
}

export function startPlayer() {
  if (started) return;
  started = true;
  void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" });
  void requestNotificationPermissionsAsync().catch(() => undefined);
  engine = createAudioPlaylist({ sources: [], updateInterval: 500, loop: "none" });
  engine.addListener("playlistStatusUpdate", status => {
    const state = usePlayer.getState();
    if (state.youtube) return;
    if (status.playing) playIntent = true;
    else if ((state.playing && !status.isBuffering) || "error" in status) playIntent = false;
    usePlayer.setState({
      playing: status.playing, buffering: status.isBuffering,
      position: status.currentTime, duration: status.duration || state.entries[state.index]?.duration || 0,
    });
    recordListening.progress(status.currentTime, status.playing);
    if (status.didJustFinish && status.currentIndex === engineMap.length - 1 && state.repeat === "off") {
      recordListening.end("ended");
      usePlayer.setState({ playing: false });
    }
  });
  engine.addListener("trackChanged", ({ previousIndex, currentIndex }) => {
    const queueIndex = engineMap[currentIndex];
    // A rebuilt queue reports its way to the current track step by step: only the final place counts.
    if (queueIndex === undefined || currentIndex !== engine!.currentIndex) return;
    const { entries, index: shown } = usePlayer.getState();
    // The shown record has no source, so the rebuilt engine stands at its first track: that is not an advance.
    if (!engineMap.includes(shown) && !engine!.playing) return;
    // Our own jump: the state is already there, nothing advanced by itself.
    if (queueIndex === shown) { refreshNearby(); return; }
    const previous = engineMap[previousIndex];
    if (previous !== undefined && entries[previous]) void cacheAfterPlay(entries[previous]!.id);
    // In the foreground a YouTube record between two own files is played instead of being skipped.
    const skipped = previous !== undefined && queueIndex > previous + 1 ? entries.slice(previous + 1, queueIndex).findIndex(e => !e.audioUrl && e.youtubeId) : -1;
    if (skipped >= 0 && AppState.currentState === "active") {
      selectIndex(previous! + 1 + skipped, "advance");
      return;
    }
    recordListening.end("ended");
    applyCurrent(queueIndex, "advance");
    refreshNearby();
  });
  restoreQueue();
  // Local copies load after the queue is restored: the whole queue switches to them then and when the
  // network comes or goes. A finished download concerns the nearby tracks only.
  useOffline.subscribe((state, previous) => {
    if (state.loaded !== previous.loaded || state.online !== previous.online) refreshSources();
    else if (state.items !== previous.items || state.totals.cacheBytes !== previous.totals.cacheBytes) refreshNearby();
  });
  // Media sources capture the header when they are created: renewed tokens go to queued tracks.
  useAuth.subscribe((state, previous) => { if (state.token && state.token !== previous.token) refreshSources(); });
}

function applyCurrent(index: number, trigger: "manual" | "advance" | "repeat", lockScreenFresh = false, record = true) {
  const { entries, playlistId } = usePlayer.getState();
  const entry = entries[index];
  if (!entry) return;
  const resolved = sourceOf(entry);
  usePlayer.setState({ index, origin: resolved?.origin ?? null, error: null, youtube: !resolved && !!entry.youtubeId, position: 0 });
  if (resolved) {
    // setActiveForLockScreen already carries the metadata, and the playback service binds
    // asynchronously, so an update right after activation would only be dropped with a warning.
    if (!lockScreenFresh && lockScreenSince && Date.now() - lockScreenSince > 2000)
      engine?.updateLockScreenMetadata(lockMetadata(entry));
    // Reshaping the queue around the same record continues its listen instead of starting a new one.
    if (record) recordListening.start(entry, playlistId, trigger, useAuth.getState().user?.id);
  }
  persistQueue();
}

/** When the lock screen controls were last activated; 0 while a restored queue has not played yet. */
let lockScreenSince = 0;

function activateLockScreen(entry: PlayEntry) {
  engine?.setActiveForLockScreen(true, lockMetadata(entry), { showNextTrack: true, showPreviousTrack: true });
  lockScreenSince = Date.now();
}

function rebuildEngine(startIndex: number, autoplay: boolean, record = true) {
  if (!engine) startPlayer();
  const { entries } = usePlayer.getState();
  stopEngine();
  // Its own stop is not a pause by the owner: a late status must not clear the intent below.
  if (!usePlayer.getState().youtube) usePlayer.setState({ playing: false });
  rebuildPending = false;
  engine!.clear();
  engineMap = [];
  engineUris = [];
  const sources: AudioSource[] = [];
  entries.forEach((entry, i) => {
    const resolved = sourceOf(entry);
    if (!resolved) return;
    sources.push(resolved.source);
    engineMap.push(i);
    engineUris.push(sourceUri(resolved.source));
  });
  // One native call for the whole queue (our patch of expo-audio).
  (engine as unknown as { addAll: (sources: AudioSource[]) => void }).addAll(sources);
  engine!.loop = usePlayer.getState().repeat === "one" ? "single" : usePlayer.getState().repeat === "all" ? "all" : "none";
  const target = engineMap.indexOf(startIndex);
  const entry = entries[startIndex];
  if (target >= 0) {
    engine!.skipTo(target);
    if (autoplay) {
      activateLockScreen(entry!);
      play();
    } else lockScreenSince = 0;
  }
  applyCurrent(startIndex, "manual", target >= 0, record);
  if (autoplay && target < 0 && entry && !entry.youtubeId)
    usePlayer.setState({ error: "Запись недоступна: у неё нет своего файла", playing: false });
}

// ---------------------------------------------------------------- public API

export type PlayOptions = { playlistId?: string | null; shuffle?: boolean; autoplay?: boolean };

/** Starts a queue: the site's «play from this result» (feature 08). */
export function playEntries(entries: PlayEntry[], startIndex = 0, options: PlayOptions = {}) {
  if (!entries.length) return;
  recordListening.end("manual");
  let list = dedupe(entries);
  let index = Math.max(0, Math.min(list.length - 1, list.findIndex(e => e.id === entries[startIndex]?.id)));
  let original: string[] | null = null;
  if (options.shuffle) {
    original = list.map(e => e.id);
    const first = options.shuffle && startIndex === 0 && !entries[startIndex] ? undefined : list[index];
    const order = shuffleIds(list.map(e => e.id).filter(id => id !== first?.id));
    const byId = new Map(list.map(e => [e.id, e]));
    list = [...(first ? [first] : []), ...order.map(id => byId.get(id)!)];
    index = 0;
  }
  usePlayer.setState({ entries: list, original, shuffle: !!options.shuffle, playlistId: options.playlistId ?? null, index });
  rebuildEngine(index, options.autoplay !== false);
}

export function playItems(items: ItemDto[], startIndex = 0, options: PlayOptions = {}) {
  playEntries(items.map(entryFromItem), startIndex, options);
}

function dedupe(entries: PlayEntry[]) {
  const seen = new Set<string>();
  return entries.filter(e => !seen.has(e.id) && seen.add(e.id));
}

export function toggle() {
  const { playing, index, entries, youtube } = usePlayer.getState();
  if (youtube) { usePlayer.setState({ playing: !playing }); return; }
  if (index < 0 || !engine) return;
  if (playing) stopEngine();
  else {
    if (rebuildPending) refreshSources();
    if (engine.trackCount === 0 && entries.length) { rebuildEngine(index, true); return; }
    // The current record has no playable source now (offline, not downloaded): go on to the next one that has.
    if (engineMap.indexOf(index) < 0) {
      const next = engineMap.find(i => i > index);
      if (next !== undefined) selectIndex(next);
      else usePlayer.setState({ error: "Нет сети: запись не скачана" });
      return;
    }
    if (!lockScreenSince && entries[index]) activateLockScreen(entries[index]);
    play();
  }
}

export function selectIndex(index: number, trigger: "manual" | "advance" = "manual") {
  const { entries, index: previousIndex } = usePlayer.getState();
  if (!entries[index]) return;
  recordListening.end(trigger === "manual" ? "manual" : "ended");
  if (trigger === "manual" && previousIndex !== index && entries[previousIndex]) void cacheAfterPlay(entries[previousIndex]!.id);
  const target = engineMap.indexOf(index);
  if (target < 0 && engine && sourceOf(entries[index]!)) {
    // It became playable after the queue was loaded: the network is back or the file has arrived.
    usePlayer.setState({ youtube: false });
    rebuildEngine(index, true);
    return;
  }
  if (target >= 0 && engine) {
    usePlayer.setState({ youtube: false });
    refreshAt(target);
    engine.skipTo(target);
    play();
    applyCurrent(index, trigger);
  } else {
    stopEngine();
    applyCurrent(index, trigger);
    if (!entries[index]!.youtubeId || !useOffline.getState().online)
      usePlayer.setState({ error: useOffline.getState().online ? "Запись недоступна: у неё нет своего файла" : "Нет сети: запись не скачана", playing: false });
    else usePlayer.setState({ playing: true });
  }
}

export function next() {
  const { index, entries, repeat } = usePlayer.getState();
  // Offline the queue skips records that are not on the phone.
  const offlineNext = useOffline.getState().online ? undefined : engineMap.find(i => i > index);
  if (!useOffline.getState().online && offlineNext !== undefined) selectIndex(offlineNext);
  else if (index + 1 < entries.length) selectIndex(index + 1);
  else if (repeat === "all" && entries.length) selectIndex(0);
}

export function previous() {
  const { index, position } = usePlayer.getState();
  if (position > 4) { void seek(0); return; }
  if (index > 0) selectIndex(index - 1);
  else void seek(0);
}

/** Called by the YouTube view when its video ends. */
export function youtubeEnded() {
  const { index, entries, repeat } = usePlayer.getState();
  recordListening.end("ended");
  if (repeat === "one") { usePlayer.setState({ position: 0 }); return; }
  if (index + 1 < entries.length) selectIndex(index + 1, "advance");
  else if (repeat === "all") selectIndex(0, "advance");
  else usePlayer.setState({ playing: false });
}

export function youtubeProgress(position: number, duration: number, playing: boolean) {
  usePlayer.setState({ position, duration, playing });
}

export async function seek(seconds: number) {
  usePlayer.setState({ position: seconds });
  if (!usePlayer.getState().youtube) await engine?.seekTo(seconds);
  recordListening.seek();
}

export function setRepeat(repeat: RepeatMode) {
  usePlayer.setState({ repeat });
  if (engine) engine.loop = repeat === "one" ? "single" : repeat === "all" ? "all" : "none";
  persistQueue();
}

export function cycleRepeat() {
  const order: RepeatMode[] = ["off", "all", "one"];
  setRepeat(order[(order.indexOf(usePlayer.getState().repeat) + 1) % order.length]!);
}

/** Shuffle keeps the current record and returns to the original order when switched off. */
export function pause() {
  stopEngine();
  if (usePlayer.getState().youtube) usePlayer.setState({ playing: false });
}

export function toggleShuffle() {
  const { shuffle, entries, index, original } = usePlayer.getState();
  const current = entries[index];
  if (!current) return;
  const byId = new Map(entries.map(e => [e.id, e]));
  let list: PlayEntry[];
  if (shuffle && original) list = original.map(id => byId.get(id)).filter((e): e is PlayEntry => !!e);
  else {
    const rest = shuffleIds(entries.map(e => e.id).filter(id => id !== current.id));
    list = [current, ...rest.map(id => byId.get(id)!)];
  }
  const position = usePlayer.getState().position;
  const wasPlaying = usePlayer.getState().playing || playIntent;
  usePlayer.setState({ entries: list, shuffle: !shuffle, original: shuffle ? null : entries.map(e => e.id), index: list.indexOf(current) });
  rebuildEngine(list.indexOf(current), wasPlaying, false);
  if (position > 1) void engine?.seekTo(position);
}

export function playNext(entry: PlayEntry) {
  const { entries, index } = usePlayer.getState();
  if (index < 0) { playEntries([entry]); return; }
  const list = entries.filter(e => e.id !== entry.id);
  const at = list.indexOf(entries[index]!) + 1;
  list.splice(at, 0, entry);
  replaceQueue(list);
}

export function enqueue(added: PlayEntry[]) {
  const { entries, index } = usePlayer.getState();
  if (index < 0) { playEntries(added, 0, { autoplay: false }); return; }
  const ids = new Set(entries.map(e => e.id));
  replaceQueue([...entries, ...added.filter(e => !ids.has(e.id))]);
}

export function removeAt(position: number) {
  const { entries, index } = usePlayer.getState();
  if (position === index) return;
  replaceQueue(entries.filter((_, i) => i !== position));
}

export function moveEntry(from: number, to: number) {
  const { entries } = usePlayer.getState();
  const list = [...entries];
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved!);
  replaceQueue(list);
}

/** Changes the queue around the current record without interrupting it. */
function replaceQueue(list: PlayEntry[]) {
  const state = usePlayer.getState();
  const current = state.entries[state.index];
  const position = state.position, playing = state.playing;
  const index = current ? list.findIndex(e => e.id === current.id) : 0;
  usePlayer.setState({ entries: list, index, original: null, shuffle: false });
  // The engine's sources are rebuilt; the current track continues from its position.
  rebuildEngine(index, playing || playIntent, current?.id !== list[index]?.id);
  if (position > 1) void engine?.seekTo(position);
}

export function clearQueue() {
  recordListening.end("manual");
  stopEngine();
  engine?.clear();
  engine?.clearLockScreenControls();
  lockScreenSince = 0;
  engineMap = [];
  usePlayer.setState({ entries: [], index: -1, playing: false, position: 0, duration: 0, original: null, youtube: false, origin: null });
  persistQueue();
}

/**
 * Switches the whole queue to the sources that suit now: local copies, the network, a renewed token.
 * A playing track keeps going, then only the tracks around it change.
 */
export function refreshSources(): void {
  const { index, entries, playing, position } = usePlayer.getState();
  if (index < 0 || !entries.length || !engine) return;
  if (playing) {
    rebuildPending = true;
    return refreshNearby();
  }
  rebuildPending = false;
  const resolved = entries.map(entry => sourceOf(entry));
  const playable = resolved.flatMap((r, i) => (r ? [i] : []));
  const sameTracks = playable.length === engineMap.length && playable.every((i, k) => engineMap[k] === i);
  if (sameTracks && playable.every((i, k) => sourceUri(resolved[i]!.source) === engineUris[k])) return;
  rebuildEngine(index, playIntent, false);
  if (position > 1) void engine.seekTo(position);
}

/** Tracks after the current one that always have their best source. */
const NEARBY = 5;

/**
 * Swaps the sources of the tracks around the current one: what was downloaded meanwhile plays from the phone.
 * The rest of the queue follows as playback reaches it. Runs for every finished file, so it must not
 * depend on the length of the queue: rebuilding a queue of 3000 tracks blocks the main thread.
 */
function refreshNearby(): void {
  const { index, playing, youtube } = usePlayer.getState();
  const currentAt = engineMap.indexOf(index), length = engineMap.length;
  if (!engine || currentAt < 0) return;
  // The paused track itself: its file has arrived or was removed.
  if (!playing && !youtube && (staleAt(currentAt) || !sourceAt(currentAt))) return refreshSources();
  for (let step = -1; step <= NEARBY; step++) {
    const k = (currentAt + step + length) % length;
    if (k !== currentAt) refreshAt(k);
  }
}

function sourceAt(k: number): AudioSource | undefined {
  return sourceOf(usePlayer.getState().entries[engineMap[k]!]!)?.source;
}

/** The source the track at this engine position should have now, if it is not the loaded one. */
function staleAt(k: number): AudioSource | null {
  const source = sourceAt(k);
  return source && sourceUri(source) !== engineUris[k] ? source : null;
}

function refreshAt(k: number) {
  const source = staleAt(k);
  // The engine may already be there while its event is on the way.
  if (!source || k === engine!.currentIndex) return;
  engine!.remove(k);
  engine!.insert(source, k);
  engineUris[k] = sourceUri(source);
}

/** Address plus the Authorization header: a renewed Kaname token makes queued network sources stale. */
function sourceUri(source: AudioSource): string {
  if (typeof source !== "object" || !source || !("uri" in source)) return String(source);
  const auth = (source.headers as Record<string, string> | undefined)?.Authorization;
  return auth ? `${String(source.uri)}#${auth.slice(-16)}` : String(source.uri);
}

// ---------------------------------------------------------------- persistence

const QUEUE_KEY = "ougi.player.queue";
let persistTimer: ReturnType<typeof setTimeout> | undefined;

function persistQueue() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const { entries, index, repeat, shuffle, playlistId, original } = usePlayer.getState();
    Storage.setItemSync(QUEUE_KEY, JSON.stringify({ entries: entries.slice(0, 5000), index, repeat, shuffle, playlistId, original }));
  }, 400);
}

function restoreQueue() {
  try {
    const raw = Storage.getItemSync(QUEUE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved.entries) || !saved.entries.length) return;
    usePlayer.setState({ entries: saved.entries, index: saved.index ?? 0, repeat: saved.repeat ?? "off", shuffle: !!saved.shuffle,
      playlistId: saved.playlistId ?? null, original: saved.original ?? null });
    rebuildEngine(Math.max(0, saved.index ?? 0), false);
  } catch {
    // A broken saved queue is ignored.
  }
}

export function newAttemptId(startedAt: number) {
  return `${startedAt}.${Crypto.randomUUID()}`;
}
