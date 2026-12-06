// AI provider settings as the window sees them (never the keys themselves: only whether each provider has one).
import { create } from 'zustand'
import type { AIState } from '@engine/ai'

interface AIStore { state: AIState | null; load: () => Promise<AIState> }

export const useAI = create<AIStore>((set) => ({
  state: null,
  load: async () => { const s = await window.api.aiSettings(); set({ state: s }); return s }
}))
