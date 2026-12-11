import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AIRequest, ProviderID, SystemVoice } from '../main/ai'
import type { BrandKit } from '../main/brand'
import type { VideoSkill } from '../videoSkills'
import type { MotionSettings } from '../assetTypes'
import type { UpdateStatus } from '../releaseUpdates'
import type { LocalEngine, StoredVoice } from '../main/voices'

export type BrandKitFile = BrandKit & { logoPath?: string | null }

export type { AISettings } from '../main/ai'
import type { AISettings } from '../main/ai'

/** IPC errors arrive as "Error invoking remote method 'x': Error: message"; keep only the message. */
const call = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args).catch((e: Error) => { throw new Error(String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) })

export interface AppInfo { platform: string; version: string; sharedURL: string; /** shared/ on disk (templates, sounds, fonts). */ sharedPath: string; testJobs: boolean; downloads: string; locale: string }

const api = {
  /** Path of a file dropped from Finder/Explorer. */
  pathForFile: (f: File): string => webUtils.getPathForFile(f),
  info: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),
  checkRelease: (manual = false): Promise<UpdateStatus> => call('releases:check', manual),
  downloadRelease: (): Promise<boolean> => call('releases:download'),
  videoSkills: (): Promise<VideoSkill[]> => call('skills:list'),
  installGitHubSkill: (repo: string): Promise<VideoSkill[]> => call('skills:github', repo),
  installFolderSkill: (): Promise<VideoSkill[] | null> => call('skills:folder'),
  removeVideoSkill: (id: string): Promise<VideoSkill[]> => call('skills:remove', id),
  skillMedia: (skillId: string, entryId: string): Promise<string> => call('skills:media', skillId, entryId),
  libraryAudio: (id: string): Promise<string> => call('library:audio', id),
  motionOpen: (settings: MotionSettings, preview = false): Promise<{ token: string; width: number; height: number }> => call('library:motion-open', settings, preview),
  motionFrame: (token: string, seconds: number): Promise<Uint8Array<ArrayBuffer>> => call('library:motion-frame', token, seconds),
  motionClose: (token: string): Promise<void> => call('library:motion-close', token),
  motionPath: (transparent: boolean): Promise<string> => call('library:motion-path', transparent),
  openMedia: (kind?: 'audio'): Promise<string[]> => ipcRenderer.invoke('dialog:openMedia', kind),
  confirmProjectChanges: (lang: 'en' | 'bn'): Promise<'save' | 'discard' | 'cancel'> => call('dialog:projectChanges', lang),
  writeProject: (path: string, text: string): Promise<void> => call('project:write', path, text),
  openProject: (): Promise<{ path: string; text: string } | null> => ipcRenderer.invoke('dialog:openProject'),
  saveDialog: (defaultName: string, kind: 'project' | 'video' | 'image' | 'subtitles'): Promise<string | null> => ipcRenderer.invoke('dialog:save', defaultName, kind),
  chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:chooseFolder'),
  writeText: (path: string, text: string): Promise<void> => ipcRenderer.invoke('fs:writeText', path, text),
  readText: (path: string): Promise<string> => ipcRenderer.invoke('fs:readText', path),
  writeBytes: (path: string, data: Uint8Array): Promise<void> => ipcRenderer.invoke('fs:writeBytes', path, data),
  fileOpen: (path: string, staged = false): Promise<number> => ipcRenderer.invoke('file:open', path, staged),
  fileWrite: (id: number, position: number, data: Uint8Array): Promise<void> => ipcRenderer.invoke('file:write', id, position, data),
  fileClose: (id: number, commit = true): Promise<void> => ipcRenderer.invoke('file:close', id, commit),
  modelsInfo: (): Promise<{ path: string; bytes: number }> => ipcRenderer.invoke('models:info'),
  deleteModels: (): Promise<void> => call('models:delete'),
  unloadVoiceEngines: (): Promise<void> => call('voices:unload'),
  showInFolder: (path: string): Promise<void> => ipcRenderer.invoke('shell:show', path),
  openPath: (path: string): Promise<string> => ipcRenderer.invoke('shell:open', path),
  aiSettings: (): Promise<AISettings & { hasKey: Record<ProviderID, boolean>; encryption: boolean }> => call('ai:settings'),
  saveAISettings: (s: Partial<AISettings>): Promise<void> => call('ai:saveSettings', s),
  /** Stores (or with '' removes) a provider's key, encrypted by the system. Keys can be written but never read back. */
  setAIKey: (p: ProviderID, key: string): Promise<void> => call('ai:setKey', p, key),
  aiRequest: <T = unknown>(req: AIRequest): Promise<T> => call<T>('ai:request', req),
  systemVoices: (): Promise<SystemVoice[]> => call('voice:systemList'),
  systemSpeak: (text: string, voice: string, rate: number): Promise<{ path: string }> => call('voice:systemSpeak', text, voice, rate),
  generatedPath: (ext: string, kind?: 'cartoon'): Promise<string> => call('media:generatedPath', ext, kind),
  brand: (): Promise<BrandKitFile> => call('brand:get'),
  saveBrand: (kit: BrandKitFile): Promise<BrandKitFile> => call('brand:save', kit),
  pickBrandLogo: (): Promise<BrandKitFile> => call('brand:pickLogo'),
  removeBrandLogo: (): Promise<BrandKitFile> => call('brand:removeLogo'),
  voices: (): Promise<StoredVoice[]> => call('voices:list'),
  addVoice: (v: StoredVoice, samples: string[]): Promise<StoredVoice> => call('voices:add', v, samples),
  updateVoice: (v: StoredVoice): Promise<void> => call('voices:update', v),
  removeVoice: (id: string): Promise<void> => call('voices:remove', id),
  localVoiceStatus: (): Promise<{ uv: boolean; ready: Record<LocalEngine, boolean> }> => call('voices:localStatus'),
  setupLocalVoice: (engine: LocalEngine): Promise<void> => call('voices:localSetup', engine),
  localSpeak: (id: string, text: string, language: string): Promise<{ path: string }> => call('voices:localSpeak', id, text, language),
  onVoiceProgress: (fn: (engine: string, line: string) => void): (() => void) => { const h = (_e: unknown, en: string, l: string) => fn(en, l); ipcRenderer.on('voices:progress', h); return () => ipcRenderer.removeListener('voices:progress', h) },
  recordFake: (): Promise<boolean> => call('record:fake'),
  recordAccess: (): Promise<string> => call('record:access'),
  recordSources: (): Promise<{ id: string; name: string; displayId: string; thumbnail: string }[]> => call('record:sources'),
  recordChoose: (id: string): Promise<void> => call('record:choose', id),
  recordStart: (displayId: string): Promise<{ canStop: boolean; canDraw: boolean }> => call('record:start', displayId),
  recordStop: (): Promise<{ samples: { t: number; x: number; y: number }[]; clicks: { id: string; t: number; x: number; y: number; zoomEnabled: boolean }[] } | null> => call('record:stop'),
  recordPath: (ext: string): Promise<string> => call('record:path', ext),
  minimize: (): Promise<void> => call('window:minimize'),
  recordReveal: (): Promise<void> => call('record:reveal'),
  recordCursorPaused: (paused: boolean): Promise<void> => call('record:cursorPaused', paused),
  onRecordDraw: (fn: () => void): (() => void) => { const h = () => fn(); ipcRenderer.on('record:drawRequested', h); return () => ipcRenderer.removeListener('record:drawRequested', h) },
  onRecordStop: (fn: () => void): (() => void) => { const h = () => fn(); ipcRenderer.on('record:stopRequested', h); return () => ipcRenderer.removeListener('record:stopRequested', h) },
  testJobs: (): Promise<unknown> => ipcRenderer.invoke('test:jobs'),
  testDone: (report: unknown): Promise<void> => ipcRenderer.invoke('test:done', report)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
