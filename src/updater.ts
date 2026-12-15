import type { AppUpdater } from "electron-updater";
import { gt, rcompare, valid } from "semver";
import type { Channel, UpdateCommand, UpdateState } from "./api";

type Release = {
  assets?: { name: string; digest?: string }[];
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
};
export function newest(releases: Release[], channel: Channel) {
  return releases
    .filter(
      (r) =>
        !r.draft &&
        (r.prerelease
          ? channel === "dev" && /^v\d+\.\d+\.\d+-dev\.\d+$/.test(r.tag_name)
          : /^v\d+\.\d+\.\d+$/.test(r.tag_name)),
    )
    .map((r) => r.tag_name.slice(1))
    .filter((v) => valid(v))
    .sort(rcompare)[0];
}

export type Preferences = Pick<UpdateState, "automatic" | "channel">;
export function createUpdater(
  backend: AppUpdater | typeof import("./mac-update").downloadDmg,
  repo: string,
  current: string,
  preferences: Preferences,
  save: (prefs: Preferences) => void,
  notify: (state: UpdateState) => void,
  list = async (): Promise<Release[]> => {
    // At most ten dev builds are retained alongside stable releases.
    const response = await fetch(
      `https://api.github.com/repos/${repo}/releases?per_page=100`,
      {
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok) throw Error(`GitHub returned ${response.status}`);
    return response.json();
  },
) {
  const manual = typeof backend === "function" ? backend : undefined;
  const engine = typeof backend === "function" ? undefined : backend;
  let dmg: { url: string; digest: string } | undefined;
  let state: UpdateState = {
    current,
    manualMac: !!manual,
    ...preferences,
    status: "idle",
  };
  function set(
    status: UpdateState["status"],
    version?: string,
    percent?: number,
  ) {
    state = { ...state, status, version, percent };
    notify(state);
  }
  if (engine) {
    engine.autoDownload = false;
    engine.autoInstallOnAppQuit = false;
    engine.allowDowngrade = false;
    engine.on("download-progress", ({ percent }) =>
      set("downloading", state.version, Math.round(percent)),
    );
    engine.on("error", (error) => {
      console.error(error);
      if (state.status === "installing") set("error");
    });
  }
  async function command(action: UpdateCommand) {
    if (
      action === "state" ||
      ["checking", "downloading", "installing"].includes(state.status)
    )
      return state;
    try {
      if (
        action === "stable" ||
        action === "dev" ||
        action === "enable" ||
        action === "disable"
      ) {
        const channel =
          action === "stable" || action === "dev" ? action : state.channel;
        const automatic =
          action === "enable" || (action !== "disable" && state.automatic);
        save({ channel, automatic });
        const changed = channel !== state.channel;
        state = { ...state, channel, automatic };
        if (!changed) {
          notify(state);
          return state;
        }
        action = "check";
        set("idle");
      }
      if (action === "check" && state.status !== "ready") {
        set("checking");
        dmg = undefined;
        const releases = await list();
        const version = newest(releases, state.channel);
        if (!version || !gt(version, current)) set("current");
        else if (manual) {
          const name = `Airo-${version}-universal.dmg`;
          const release = releases.find((r) => r.tag_name === "v" + version);
          const digest = release?.assets?.find((a) => a.name === name)?.digest;
          if (!digest || !/^sha256:[a-f0-9]{64}$/.test(digest))
            throw Error("Missing DMG or SHA-256 digest");
          dmg = {
            url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
            digest,
          };
          set("available", version);
        } else if (engine) {
          // Pin the manifest to the selected tag even if another build publishes mid-check.
          engine.setFeedURL({
            provider: "generic",
            url: `https://github.com/${repo}/releases/download/v${version}/`,
            useMultipleRangeRequest: false,
          });
          engine.allowPrerelease = state.channel === "dev";
          const result = await engine.checkForUpdates();
          if (!result || result.updateInfo.version !== version)
            throw Error("Unexpected update manifest");
          if (result.isUpdateAvailable) set("available", version);
          else set("current");
        }
      } else if (action === "download" && state.status === "available") {
        set("downloading", state.version, 0);
        if (manual && dmg) {
          await manual(dmg.url, dmg.digest, (percent) =>
            set("downloading", state.version, percent),
          );
          set("opened", state.version);
        } else if (engine) {
          await engine.downloadUpdate();
          set("ready", state.version);
        }
      } else if (engine && action === "install" && state.status === "ready") {
        set("installing", state.version);
        engine.quitAndInstall();
      }
    } catch (error) {
      console.error("Update failed", error);
      set("error");
    }
    return state;
  }
  function poll() {
    if (state.automatic) void command("check");
  }
  return { command, poll };
}
