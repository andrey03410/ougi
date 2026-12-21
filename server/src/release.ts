import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const releaseSchema = z.object({
  versionCode: z.number().int().positive(),
  versionName: z.string().min(1).max(64),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.number().int().positive(),
  publishedAt: z.string().datetime({ offset: true }),
  minVersionCode: z.number().int().positive(),
});
export type Release = z.infer<typeof releaseSchema>;

/** The release baked into the image: release/release.json + release/ougi.apk (T04, T06). */
export async function currentRelease(dir: string): Promise<{ release: Release; apk: string } | null> {
  const apk = join(dir, "ougi.apk");
  try {
    const release = releaseSchema.parse(JSON.parse(await readFile(join(dir, "release.json"), "utf8")));
    const info = await stat(apk);
    if (!info.isFile() || info.size !== release.size) return null;
    return { release, apk };
  } catch {
    return null;
  }
}
