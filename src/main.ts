import { app, BrowserWindow, ipcMain } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execute } from "./cli";
const page = join(__dirname, "ui/index.html");
let background: AbortController | undefined;
let active: AbortController | undefined;
function openWindow() {
  const win = new BrowserWindow({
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
    backgroundColor: "#fafafa",
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("closed", () => {
    active?.abort();
    background?.abort();
  });
  void win.loadFile(page);
}
ipcMain.handle("request", async (e, action) => {
  if (
    e.senderFrame !== e.sender.mainFrame ||
    e.senderFrame.url !== pathToFileURL(page).href ||
    active
  )
    throw Error("Request unavailable");
  // A polling read should never block a user-initiated operation.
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
  active = new AbortController();
  try {
    return await execute(action, active.signal);
  } catch (error) {
    throw Error(
      active.signal.aborted
        ? "Stopped waiting. Remote changes may continue. Refresh to check."
        : (error as Error).message,
    );
  } finally {
    active = undefined;
  }
});
ipcMain.on("stop", (e) => {
  if (e.senderFrame === e.sender.mainFrame) active?.abort();
});
app.whenReady().then(openWindow);
app.on("window-all-closed", () => app.quit());
