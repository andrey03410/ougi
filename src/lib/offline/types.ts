// Offline snapshot of Hibiki 34: GET /api/offline/library.
export type OfflineFile = {
  sourceId: string;
  fileId: string;
  hash: string;
  mime: string;
  kind: "audio" | "video";
  bytes: number;
  duration: number | null;
  hasAudio: boolean | null;
  width?: number;
  height?: number;
  quality?: { label: string; class: string; format: string } | null;
  url: string;
  /** Sound of a video file without re-encoding (/files/:id/audio). */
  audio?: { url: string; bytes: number | null; mime: string } | null;
};
export type OfflineItem = {
  id: string;
  title: string;
  kind: "audio" | "video";
  duration: number | null;
  performance: string;
  voices: string[];
  favorite: boolean;
  tags: { id: string; name: string; group: string; parentIds: string[] }[];
  sourcePath: string[];
  artists: string[];
  extras: string[];
  preferred: OfflineFile | null;
  files: OfflineFile[];
  visual: { trackId: string; fileId: string; hash: string; streamIndex: number | null; revision: number; duration: number;
    width?: number; height?: number; url?: string; bytes?: number | null } | null;
  artworkPath: string | null;
  playable: boolean;
};
export type OfflineLibrary = { revision: string; generatedAt?: string; items: OfflineItem[] };

export type SubscriptionKind = "all" | "playlist" | "item";
export type Subscription = { kind: SubscriptionKind; target: string; video: boolean; title: string; createdAt: number };
export type FileRole = "audio" | "video" | "artwork";
/** absent: the server has no such file (a record without artwork); not an error. */
export type FileState = "queued" | "downloading" | "done" | "failed" | "paused" | "absent";
export type FileRow = {
  key: string; itemId: string; fileId: string; role: FileRole; url: string; bytes: number | null; hash: string | null;
  path: string; state: FileState; downloaded: number; error: string | null; updatedAt: number;
  /** Interrupted and can go on from where it stopped: finished before new files. In memory only. */
  first?: boolean;
};
/** Local copies of one record, as the player needs them. */
export type LocalCopy = { audio?: string; video?: string; artwork?: string; complete: boolean };
