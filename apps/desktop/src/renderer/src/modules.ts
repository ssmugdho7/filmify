import { create } from 'zustand'
import type { Page } from '@engine/intents'

export const OPTIONAL_MODULES = ['content', 'ad', 'captions', 'voice', 'myVoices', 'music', 'brand', 'aiEdit'] as const
export type OptionalModule = (typeof OPTIONAL_MODULES)[number]
const KEY = 'filmify.disabledModules'

function load(): OptionalModule[] {
  try {
    const disabled: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(disabled) ? OPTIONAL_MODULES.filter((module) => disabled.includes(module)) : []
  } catch { return [] }
}

export const useModules = create<{
  disabled: OptionalModule[]
  setEnabled: (id: OptionalModule, enabled: boolean) => void
}>((set) => ({
  disabled: load(),
  setEnabled: (id, enabled) => set((state) => {
    const disabled = enabled ? state.disabled.filter((value) => value !== id) : [...new Set([...state.disabled, id])]
    localStorage.setItem(KEY, JSON.stringify(disabled))
    return { disabled }
  })
}))

export const moduleEnabled = (id: Page | OptionalModule, disabled: OptionalModule[]): boolean =>
  !disabled.some((module) => module === id)

export const moduleTitle = (id: OptionalModule) => id === 'aiEdit' ? 'aiEdit.title' : `ux.nav.${id}`
