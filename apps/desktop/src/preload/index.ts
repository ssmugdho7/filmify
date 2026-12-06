import { contextBridge, ipcRenderer, webUtils } from 'electron'

export interface AppInfo { platform: string; version: string; sharedURL: string; testJobs: boolean; downloads: string; locale: string }

const api = {
  /** Path of a file dropped from Finder/Explorer. */
  pathForFile: (f: File): string => webUtils.getPathForFile(f),
  info: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),
  openMedia: (): Promise<string[]> => ipcRenderer.invoke('dialog:openMedia'),
  openProject: (): Promise<{ path: string; text: string } | null> => ipcRenderer.invoke('dialog:openProject'),
  saveDialog: (defaultName: string, kind: 'project' | 'video' | 'image' | 'subtitles'): Promise<string | null> => ipcRenderer.invoke('dialog:save', defaultName, kind),
  chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:chooseFolder'),
  writeText: (path: string, text: string): Promise<void> => ipcRenderer.invoke('fs:writeText', path, text),
  readText: (path: string): Promise<string> => ipcRenderer.invoke('fs:readText', path),
  writeBytes: (path: string, data: Uint8Array): Promise<void> => ipcRenderer.invoke('fs:writeBytes', path, data),
  fileOpen: (path: string): Promise<number> => ipcRenderer.invoke('file:open', path),
  fileWrite: (id: number, position: number, data: Uint8Array): Promise<void> => ipcRenderer.invoke('file:write', id, position, data),
  fileClose: (id: number): Promise<void> => ipcRenderer.invoke('file:close', id),
  modelsInfo: (): Promise<{ path: string; bytes: number }> => ipcRenderer.invoke('models:info'),
  deleteModels: (): Promise<void> => ipcRenderer.invoke('models:delete'),
  showInFolder: (path: string): Promise<void> => ipcRenderer.invoke('shell:show', path),
  openPath: (path: string): Promise<string> => ipcRenderer.invoke('shell:open', path),
  testJobs: (): Promise<unknown> => ipcRenderer.invoke('test:jobs'),
  testDone: (report: unknown): Promise<void> => ipcRenderer.invoke('test:done', report)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
