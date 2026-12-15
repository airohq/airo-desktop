import { contextBridge, ipcRenderer } from "electron";
import type { API } from "./api";
contextBridge.exposeInMainWorld("airo", {
  request: (action) => ipcRenderer.invoke("request", action),
  stop: () => ipcRenderer.send("stop"),
} satisfies API);
