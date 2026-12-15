import { contextBridge, ipcRenderer } from "electron";
import type { API } from "./api";
contextBridge.exposeInMainWorld("airo", {
  update: (command) => ipcRenderer.invoke("update", command),
  onUpdate: (listener) => {
    const handle = (
      _event: Electron.IpcRendererEvent,
      state: Parameters<typeof listener>[0],
    ) => listener(state);
    ipcRenderer.on("update", handle);
    return () => {
      ipcRenderer.removeListener("update", handle);
    };
  },
  request: (action) => ipcRenderer.invoke("request", action),
  stop: () => ipcRenderer.send("stop"),
} satisfies API);
