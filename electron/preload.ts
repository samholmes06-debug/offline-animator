import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  setDirty: (d: boolean) => ipcRenderer.send('app:dirty', d),
  listStyles: () => ipcRenderer.invoke('styles:list'),
  openStylesFolder: () => ipcRenderer.invoke('styles:openFolder'),
  saveProject: (json: string, current: string | null, saveAs: boolean) => ipcRenderer.invoke('project:save', json, current, saveAs),
  openProject: () => ipcRenderer.invoke('project:open'),
  exportBegin: (o: any) => ipcRenderer.invoke('export:begin', o),
  exportFrame: (data: Uint8Array) => ipcRenderer.invoke('export:frame', data),
  exportEnd: (cancel: boolean) => ipcRenderer.invoke('export:end', cancel),
  writeAe: (name: string, files: any[], testDir?: string) => ipcRenderer.invoke('ae:write', name, files, testDir),
  showItem: (p: string) => ipcRenderer.invoke('shell:showItem', p),
});
