// Ready-made content shared with the macOS app: 20 text presets (shared/templates/text-presets.json), Reels layouts,
// 16 sound effects and 4 music beds (shared/audio, original and royalty-free).
import presetsJson from '@shared/templates/text-presets.json'
import sfxJson from '@shared/audio/sound-effects.json'
import musicJson from '@shared/audio/music-beds.json'
import type { Clip, MediaItem, Project, RGBA, TextAnimation, TextLayer } from './model'
import { newClip, newProject, newTextLayer, pathToFileURL, rgba, solidContent, textContent, uuid } from './model'

export interface TextPreset {
  id: string
  text: { en: string; bn: string }
  size: number
  color: RGBA
  stroke: RGBA | null
  strokeWidth: number
  box: RGBA | null
  animation: TextAnimation
  x: number
  y: number
  duration: number
  brandRole: string | null
  bold: boolean
}

export const TEXT_PRESETS = presetsJson as TextPreset[]

export function presetLayer(p: TextPreset, bangla: boolean): TextLayer {
  return newTextLayer(bangla ? p.text.bn : p.text.en, {
    fontName: p.bold ? 'Hind Siliguri Bold' : 'Hind Siliguri', fontSize: p.size, color: p.color, stroke: p.stroke ?? undefined,
    strokeWidth: p.strokeWidth, background: p.box ?? undefined, animation: p.animation
  })
}

export function presetClip(p: TextPreset, start: number, bangla: boolean): Clip {
  return newClip(textContent(presetLayer(p, bangla)), start, p.duration, { baseTransform: { x: p.x, y: p.y, scale: 1, rotation: 0, opacity: 1 } })
}

// MARK: - Sounds

export interface Sound { id: string; file: string; titleKey?: string; seconds?: number; bpm?: number }
export const SOUND_EFFECTS = sfxJson as Sound[]
export const MUSIC_BEDS = musicJson as Sound[]

/** A media item for a bundled sound (`sharedPath` is shared/ on disk). */
export function soundItem(s: Sound, sharedPath: string, duration: number): MediaItem {
  const sep = sharedPath.includes('\\') ? '\\' : '/'
  return { id: uuid(), url: pathToFileURL(sharedPath + sep + s.file.split('/').join(sep)), kind: 'audio', duration }
}

// MARK: - Reels templates (9:16 layouts you fill with your own media; same as the macOS app)

const text = (t: string, start: number, duration: number, y: number, extra: Partial<TextLayer> = {}): Clip =>
  newClip(textContent(newTextLayer(t, { fontName: 'Hind Siliguri Bold', ...extra })), start, duration, { baseTransform: { x: 0.5, y, scale: 1, rotation: 0, opacity: 1 } })

export interface ReelsTemplate { id: string; titleKey: string; make: (bangla: boolean) => Project }

export const REELS_TEMPLATES: ReelsTemplate[] = [
  {
    id: 'hook-3-tips', titleKey: 'template.hook3tips', make: (bn) => {
      const p = newProject(); p.aspect = 'portrait9x16'
      const lines = bn ? ['৩টি টিপস যা কেউ বলে না', 'টিপ ১', 'টিপ ২', 'টিপ ৩', 'আরও জানতে ফলো করুন'] : ['3 tips nobody tells you', 'Tip 1', 'Tip 2', 'Tip 3', 'Follow for more']
      p.tracks[1].clips = lines.map((l, i) => text(l, i * 2.5, 2.5, 0.3, { fontSize: i === 0 ? 110 : 96, animation: i === 0 ? 'popIn' : 'slideIn' }))
      p.tracks[0].clips = [newClip(solidContent(rgba(0.08, 0.08, 0.12)), 0, 12.5)]
      return p
    }
  },
  {
    id: 'before-after', titleKey: 'template.beforeAfter', make: (bn) => {
      const p = newProject(); p.aspect = 'portrait9x16'
      const b = text(bn ? 'পরে' : 'AFTER', 3, 3, 0.15, { fontSize: 120, background: rgba(0.1, 0.7, 0.3), animation: 'popIn' })
      b.transitionIn = 'whipPan'
      p.tracks[1].clips = [text(bn ? 'আগে' : 'BEFORE', 0, 3, 0.15, { fontSize: 120, background: rgba(0.9, 0.2, 0.2), animation: 'popIn' }), b]
      return p
    }
  },
  {
    id: 'quote', titleKey: 'template.quote', make: (bn) => {
      const p = newProject(); p.aspect = 'portrait9x16'
      p.tracks[0].clips = [newClip(solidContent(rgba(0.12, 0.05, 0.2)), 0, 8)]
      p.tracks[1].clips = [text(bn ? '“আপনার উক্তি এখানে”' : '“Your quote here”', 0.3, 7.7, 0.45, { fontSize: 88, animation: 'typewriter', fontName: 'Hind Siliguri' })]
      return p
    }
  },
  {
    id: 'product', titleKey: 'template.product', make: (bn) => {
      const p = newProject(); p.aspect = 'portrait9x16'
      const texts = bn ? ['নতুন', 'পণ্যের নাম', '৳ ৯৯৯', 'এখনই অর্ডার করুন'] : ['NEW', 'Product Name', '৳ 999', 'Order Now']
      const anims: TextAnimation[] = ['popIn', 'fadeUp', 'bounce', 'glow']
      p.tracks[1].clips = texts.map((t, i) => text(t, i * 1.5, 6 - i * 1.5, 0.2 + i * 0.18, { fontSize: 100, color: i === 2 ? rgba(1, 0.85, 0.1) : rgba(1, 1, 1), animation: anims[i] }))
      return p
    }
  }
]
