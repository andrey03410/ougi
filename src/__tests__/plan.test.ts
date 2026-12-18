import { describe, expect, it } from "@jest/globals";
import { extension, filesFor, sizedArtwork } from "@/lib/offline/plan";
import type { OfflineItem } from "@/lib/offline/types";

const base: OfflineItem = {
  id: "i1", title: "Song", kind: "audio", duration: 200, performance: "original", voices: [], favorite: false, tags: [],
  sourcePath: [], artists: [], extras: [], files: [], visual: null, artworkPath: "/api/items/i1/artwork", playable: true,
  preferred: { sourceId: "s1", fileId: "f1", hash: "h".repeat(64), mime: "audio/flac", kind: "audio", bytes: 30_000_000,
    duration: 200, hasAudio: true, url: "/files/f1" },
};

describe("filesFor", () => {
  it("keeps the original sound file and the cover", () => {
    const files = filesFor(base, true);
    expect(files.map(f => f.role)).toEqual(["audio", "artwork"]);
    expect(files[0]).toMatchObject({ url: "/files/f1", bytes: 30_000_000, hash: "h".repeat(64) });
  });

  it("takes only the sound view of a video when video is off", () => {
    const video: OfflineItem = { ...base, kind: "video", preferred: { ...base.preferred!, mime: "video/mp4", kind: "video", bytes: 90_000_000,
      audio: { url: "/files/f1/audio", bytes: 6_000_000, mime: "audio/mp4" } } };
    expect(filesFor(video, false)[0]).toMatchObject({ url: "/files/f1/audio", bytes: 6_000_000, key: expect.stringMatching(/:sound$/) });
    expect(filesFor(video, true)[0]).toMatchObject({ url: "/files/f1", bytes: 90_000_000 });
  });

  it("adds the song's picture track only with video", () => {
    const song: OfflineItem = { ...base, visual: { trackId: "t", fileId: "v1", hash: "v", streamIndex: 0, revision: 1, duration: 200, bytes: 50 } };
    expect(filesFor(song, true).map(f => f.role)).toEqual(["audio", "video", "artwork"]);
    expect(filesFor(song, false).map(f => f.role)).toEqual(["audio", "artwork"]);
  });

  it("downloads nothing for YouTube-only records", () => {
    expect(filesFor({ ...base, playable: false, preferred: null }, true)).toEqual([]);
  });

  it("changes the key when the server file changes, so the new file replaces the old one", () => {
    const next = { ...base, preferred: { ...base.preferred!, fileId: "f2", hash: "n".repeat(64), mime: "audio/flac" } };
    expect(filesFor(next, true)[0]!.key).not.toBe(filesFor(base, true)[0]!.key);
  });
});

describe("extension", () => {
  it("names files by their real format", () => {
    expect(extension("audio/flac", "audio")).toBe("flac");
    expect(extension("audio/mpeg", "audio")).toBe("mp3");
    expect(extension("audio/mp4", "audio")).toBe("m4a");
    expect(extension("video/mp4", "audio")).toBe("mp4");
    expect(extension("video/mp4", "audio", true)).toBe("m4a");
  });

  it("keeps an artwork size already present in the path", () => {
    const item: OfflineItem = { ...base, artworkPath: "/api/items/i1/artwork?size=cover" };
    expect(filesFor(item, false).find(f => f.role === "artwork")?.url).toBe("/api/items/i1/artwork?size=cover");
  });
});

describe("sizedArtwork", () => {
  it("replaces or adds the size", () => {
    expect(sizedArtwork("/api/items/i1/artwork?size=cover", "thumb")).toBe("/api/items/i1/artwork?size=thumb");
    expect(sizedArtwork("/api/items/i1/artwork", "cover")).toBe("/api/items/i1/artwork?size=cover");
    expect(sizedArtwork("/a?x=1&size=cover", "thumb")).toBe("/a?x=1&size=thumb");
  });
});

