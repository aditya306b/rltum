const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  createRoom: (apiKey) => ipcRenderer.invoke("create-room", apiKey),
  confirmControl: () => ipcRenderer.invoke("confirm-control"),
  revokeControl: () => ipcRenderer.invoke("revoke-control"),
  inject: (ev) => ipcRenderer.invoke("inject", ev),
});
