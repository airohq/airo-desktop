import { contextBridge, ipcRenderer } from "electron";
import type { API } from "./api";
let watchId = 0;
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
  watchAgents: (scope, listener) => {
    const id = ++watchId;
    const handle = (
      _event: Electron.IpcRendererEvent,
      subscription: number,
      agents: Parameters<typeof listener>[0],
    ) => {
      if (subscription === id) listener(agents);
    };
    ipcRenderer.on("agents", handle);
    ipcRenderer.send("watch-agents", scope, id);
    return () => {
      ipcRenderer.removeListener("agents", handle);
      ipcRenderer.send("watch-agents", null);
    };
  },
  onChat: (listener) => {
    const handle = (
      _event: Electron.IpcRendererEvent,
      event: Parameters<typeof listener>[0],
    ) => listener(event);
    ipcRenderer.on("chat", handle);
    return () => {
      ipcRenderer.removeListener("chat", handle);
    };
  },
  request: (action) => ipcRenderer.invoke("request", action),
  stop: () => ipcRenderer.send("stop"),
} satisfies API);
