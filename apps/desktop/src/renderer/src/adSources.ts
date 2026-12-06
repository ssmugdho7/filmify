// What "Make an ad" needs from outside the engine: bundled music and sound effects, file lengths and picture sizes.
import type { AdRequest, SoundFile } from '@engine/ads'
import { loadImage, mediaURL, probeMedia } from '@engine/media'
import { fileURLToPath, type MediaItem, type Size } from '@engine/model'
import { MUSIC_BEDS, SOUND_EFFECTS, type Sound } from '@engine/templates'

const join = (base: string, rel: string) => {
  const sep = base.includes('\\') ? '\\' : '/'
  return base + sep + rel.split('/').join(sep)
}

async function resolve(list: Sound[], id: string, sharedPath: string): Promise<SoundFile | null> {
  const s = list.find((x) => x.id === id)
  if (!s) return null
  const path = join(sharedPath, s.file)
  const seconds = (await probeMedia(path))?.duration ?? s.seconds
  return seconds ? { path, seconds } : null
}

export async function pictureSizes(items: MediaItem[]): Promise<Map<string, Size>> {
  const sizes = new Map<string, Size>()
  await Promise.all(items.map(async (m) => {
    try {
      if (m.kind === 'image') { const b = await loadImage(mediaURL(m)); sizes.set(m.id, { width: b.width, height: b.height }); b.close() }
      else { const p = await probeMedia(fileURLToPath(m.url)); if (p?.width && p.height) sizes.set(m.id, { width: p.width, height: p.height }) }
    } catch { /* a picture that cannot be read is placed at a default size */ }
  }))
  return sizes
}

export function adSources(sharedPath: string): Pick<AdRequest, 'musicBed' | 'sfx' | 'durationOf'> {
  return {
    musicBed: (mood) => resolve(MUSIC_BEDS, mood, sharedPath),
    sfx: (id) => resolve(SOUND_EFFECTS, id, sharedPath),
    durationOf: async (path) => (await probeMedia(path))?.duration
  }
}
