import type { AppUpdater } from "electron-updater";
import { gt, rcompare, valid } from "semver";
import type { Channel, UpdateCommand, UpdateState } from "./api";

type Release = { tag_name: string; draft: boolean; prerelease: boolean };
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
  engine: AppUpdater,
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
  let state: UpdateState = { current, ...preferences, status: "idle" };
  function set(
    status: UpdateState["status"],
    version?: string,
    percent?: number,
  ) {
    state = { ...state, status, version, percent };
    notify(state);
  }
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
        const version = newest(await list(), state.channel);
        if (!version || !gt(version, current)) set("current");
        else {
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
        await engine.downloadUpdate();
        set("ready", state.version);
      } else if (action === "install" && state.status === "ready") {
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
