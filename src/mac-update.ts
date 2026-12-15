import { app, session, shell } from "electron";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

// Use Chromium's download manager so macOS applies normal download quarantine.
export async function downloadDmg(
  url: string,
  digest: string,
  progress: (percent: number) => void,
) {
  const downloads = session.fromPartition("airo-mac-updates");
  const folder = await mkdtemp(join(app.getPath("downloads"), "Airo-"));
  const file = join(folder, "Airo.dmg");
  try {
    await new Promise<void>((resolve, reject) => {
      const start = (_: Electron.Event, item: Electron.DownloadItem) => {
        clearTimeout(timeout);
        item.setSavePath(file);
        item.on("updated", () => {
          const total = item.getTotalBytes();
          if (total)
            progress(Math.round((100 * item.getReceivedBytes()) / total));
        });
        item.once("done", (_, status) => {
          if (status === "completed") resolve();
          else reject(Error("DMG download " + status));
        });
      };
      const timeout = setTimeout(() => {
        downloads.off("will-download", start);
        reject(Error("DMG download did not start"));
      }, 30000);
      downloads.once("will-download", start);
      downloads.downloadURL(url);
    });
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    if ("sha256:" + hash.digest("hex") !== digest)
      throw Error("DMG checksum mismatch");
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  }
  const error = await shell.openPath(file);
  if (error) throw Error(error);
}
