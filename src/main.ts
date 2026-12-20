import { app, dialog, Menu, MenuItem, BrowserWindow, ipcMain } from "electron";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execute, watchResources } from "./workspace";
import { readFileSync, writeFileSync } from "node:fs";
import { downloadDmg } from "./mac-update";
import { autoUpdater } from "electron-updater";
import { createUpdater, type Preferences } from "./updater";
import type { SettingsTarget, UpdateState } from "./api";
const page = join(__dirname, "ui/index.html");
const updateRepo = app.isPackaged && require("../package.json").updateRepo;
const backgroundTest =
  !app.isPackaged && process.env.AIRO_TEST_BACKGROUND === "1";
if (backgroundTest && process.platform === "darwin")
  app.setActivationPolicy("accessory");

const busyWindows = new Set<BrowserWindow>();
function openWindow(initial?: SettingsTarget) {
  const scope = initial?.scope;
  let background: AbortController | undefined;
  let active: AbortController | undefined;
  const win = new BrowserWindow({
    ...(scope
      ? {
          width: 900,
          height: 660,
          minWidth: 740,
          ...(process.platform === "darwin"
            ? {
                titleBarStyle: "hidden" as const,
                trafficLightPosition: { x: 15, y: 13 },
              }
            : {}),
          minHeight: 480,
          title: "Tenant settings — " + scope.tenant,
        }
      : {
          width: 1280,
          height: 820,
          minWidth: 990,
          minHeight: 620,
          title: "Airo",
          ...(process.platform === "darwin"
            ? {
                titleBarStyle: "hidden" as const,
                trafficLightPosition: { x: 18, y: 21 },
              }
            : {}),
        }),
    show: !scope && !backgroundTest,
    focusable: !backgroundTest,
    backgroundColor: "#fafafa",
    webPreferences: {
      backgroundThrottling: !backgroundTest,
      preload: join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  const ipc = win.webContents.ipc;
  ipc.handle("settingsTarget", () => initial);
  if (scope) {
    if (!backgroundTest) win.once("ready-to-show", () => win.show());
  } else {
    setupUpdates(win);
    let settings: BrowserWindow | undefined;
    function closeSettings() {
      if (settings && !settings.isDestroyed()) settings.destroy();
      settings = undefined;
    }
    win.on("closed", closeSettings);
    win.webContents.on("did-start-loading", closeSettings);
    ipc.on("settings", (event, target?: SettingsTarget) => {
      if (
        event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(page).href
      )
        return;
      if (!target) return closeSettings();
      if (!settings || settings.isDestroyed()) settings = openWindow(target);
      else {
        if (!backgroundTest) {
          if (settings.isMinimized()) settings.restore();
          settings.show();
        }
        if (target.connection)
          settings.webContents.send("openConnection", target.connection);
      }
    });
  }
  const subscriptions = new Map<number, AbortController>();
  function stopWatches() {
    for (const c of subscriptions.values()) c.abort();
    subscriptions.clear();
  }
  win.webContents.on("did-start-loading", stopWatches);
  function watch(
    e: Electron.IpcMainEvent,
    id: number,
    action: import("./api").WatchAction | null,
  ) {
    if (
      e.sender !== win.webContents ||
      e.senderFrame !== e.sender.mainFrame ||
      e.senderFrame?.url !== pathToFileURL(page).href
    )
      return;
    subscriptions.get(id)?.abort();
    subscriptions.delete(id);
    if (!action) return;
    const controller = new AbortController();
    subscriptions.set(id, controller);
    function notify(data: unknown, error?: string) {
      if (!controller.signal.aborted && !e.sender.isDestroyed())
        e.sender.send("snapshot", id, data, error);
    }
    void watchResources(action, controller.signal, notify).catch((error) =>
      notify(undefined, error.message),
    );
  }
  ipc.on("watch", watch);
  win.on("closed", () => {
    busyWindows.delete(win);
    stopWatches();
    active?.abort();
    background?.abort();
  });
  ipc.handle("request", async (e, action) => {
    if (
      e.senderFrame !== e.sender.mainFrame ||
      e.senderFrame.url !== pathToFileURL(page).href ||
      active
    )
      throw Error("Request unavailable");
    // A background read should never block a user-initiated operation.
    background?.abort();
    if (action.op === "agents") {
      const read = new AbortController();
      background = read;
      try {
        return await execute(action, read.signal);
      } finally {
        if (background === read) background = undefined;
      }
    }
    busyWindows.add(win);
    active = new AbortController();
    try {
      const { signal } = active;
      const result = await execute(action, signal, (event) => {
        if (!signal.aborted && !e.sender.isDestroyed())
          e.sender.send("chat", event);
      });
      if (action.op !== "exportAgent") return result;
      if (!result || !("metadata" in result))
        throw Error("Missing agent manifest");
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: "Export agent",
        message:
          "The full agent spec may contain sensitive instructions or values. Review the file before sharing.",
        defaultPath: result.metadata.name + ".agent.json",
        filters: [{ name: "Agent manifest", extensions: ["json"] }],
      });
      if (!canceled && !signal.aborted)
        await writeFile(filePath, JSON.stringify(result, null, 2) + "\n", {
          mode: 0o600,
        });
    } catch (error) {
      throw Error(
        active.signal.aborted
          ? "Stopped waiting. Remote changes may continue. Refresh to check."
          : (error as Error).message,
      );
    } finally {
      busyWindows.delete(win);
      active = undefined;
    }
  });
  ipc.on("stop", (e) => {
    if (e.senderFrame === e.sender.mainFrame) active?.abort("stop");
  });
  void win.loadFile(page);
  return win;
}
app.whenReady().then(() => {
  if (app.dock && !updateRepo) {
    if (!app.isPackaged) app.dock.setIcon(join(__dirname, "../brand/airo.png"));
    app.dock.setBadge("DEV");
  }
  openWindow();
});
app.on("window-all-closed", () => app.quit());

function setupUpdates(win: BrowserWindow) {
  if (!updateRepo || (process.platform === "linux" && !process.env.APPIMAGE)) {
    ipcMain.handle("update", () => null);
    return;
  }
  const file = join(app.getPath("userData"), "updates.json");
  const manualMac =
    process.platform === "darwin" && require("../package.json").manualMac;
  const prefs: Preferences = {
    channel: manualMac ? "dev" : "stable",
    automatic: true,
  };
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (saved.channel === "dev" || saved.channel === "stable")
      prefs.channel = saved.channel;
    if (saved.automatic === false) prefs.automatic = false;
  } catch {
    /* First launch or invalid preferences. */
  }
  function send(state: UpdateState | "show") {
    if (!win.isDestroyed()) win.webContents.send("update", state);
  }
  const updater = createUpdater(
    manualMac ? downloadDmg : autoUpdater,
    updateRepo,
    app.getVersion(),
    prefs,
    (value) => writeFileSync(file, JSON.stringify(value)),
    send,
  );
  ipcMain.handle("update", (e, action) => {
    if (
      e.senderFrame !== win.webContents.mainFrame ||
      e.senderFrame?.url !== pathToFileURL(page).href
    )
      throw Error("Invalid sender");
    return updater.command(
      action === "install" && busyWindows.size ? "state" : action,
    );
  });
  const applicationMenu = Menu.getApplicationMenu();
  const menu = applicationMenu?.items[0]?.submenu;
  menu?.insert(
    1,
    new MenuItem({
      label: "Check for Updates…",
      click() {
        send("show");
        void updater.command("check");
      },
    }),
  );
  if (applicationMenu) Menu.setApplicationMenu(applicationMenu);
  setTimeout(updater.poll, 10000).unref();
  setInterval(updater.poll, 4 * 3600000).unref();
}
