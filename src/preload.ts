import { contextBridge, ipcRenderer } from "electron";
import type { API } from "./api";
let watchId = 0;
contextBridge.exposeInMainWorld("airo", {
  onImport: (listener) => {
    const handle = (
      _event: Electron.IpcRendererEvent,
      ...args: Parameters<typeof listener>
    ) => listener(...args);
    ipcRenderer.on("importAgent", handle);
    ipcRenderer.send("importAvailable", true);
    return () => {
      ipcRenderer.removeListener("importAgent", handle);
      ipcRenderer.send("importAvailable", false);
    };
  },
  settingsTarget: () => ipcRenderer.invoke("settingsTarget"),
  settings: (target) => ipcRenderer.send("settings", target),
  onOpenConnection: (listener) => {
    const handle = (_event: Electron.IpcRendererEvent, name: string) =>
      listener(name);
    ipcRenderer.on("openConnection", handle);
    return () => {
      ipcRenderer.removeListener("openConnection", handle);
    };
  },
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
  watch: (action, listener, onError) => {
    const id = ++watchId;
    const handle = (
      _event: Electron.IpcRendererEvent,
      subscription: number,
      data: Parameters<typeof listener>[0],
      error?: string,
    ) => {
      if (subscription !== id) return;
      if (error) onError?.(error);
      else listener(data);
    };
    ipcRenderer.on("snapshot", handle);
    ipcRenderer.send("watch", id, action);
    return () => {
      ipcRenderer.removeListener("snapshot", handle);
      ipcRenderer.send("watch", id, null);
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
