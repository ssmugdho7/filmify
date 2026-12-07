// AI provider settings as the window sees them (never the keys themselves: only whether each provider has one).
import { create } from 'zustand'
import type { AIState } from '@engine/ai'

interface AIStore {
  state: AIState | null
  savingTokenSaver: boolean
  load: () => Promise<AIState>
  setTokenSaver: (enabled: boolean) => Promise<void>
}

export const useAI = create<AIStore>((set, get) => ({
  state: null,
  savingTokenSaver: false,
  load: async () => {
    const before = get()
    const loaded = await window.api.aiSettings()
    const after = get()
    // A refresh from another page can overlap a preference change.
    const state = after.state && (before.savingTokenSaver || after.savingTokenSaver ||
      before.state?.tokenSaver !== after.state.tokenSaver)
      ? { ...loaded, tokenSaver: after.state.tokenSaver } : loaded
    set({ state })
    return state
  },
  setTokenSaver: async (enabled) => {
    const { state, savingTokenSaver } = get()
    if (!state || savingTokenSaver) return
    set({ state: { ...state, tokenSaver: enabled }, savingTokenSaver: true })
    try { await window.api.saveAISettings({ tokenSaver: enabled }) }
    catch (error) {
      set(({ state: current }) => ({ state: current ? { ...current, tokenSaver: state.tokenSaver } : current }))
      throw error
    } finally { set({ savingTokenSaver: false }) }
  }
}))
