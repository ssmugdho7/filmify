// Export targets for each platform (shared/presets/platforms.json, same as the macOS app) and reframing a
// project made in one shape into another (e.g. a 16:9 project as a 9:16 Reel).
import platformsJson from '@shared/presets/platforms.json'
import type { Project } from './model'
import { canvasSize } from './model'
import type { Ctx, Drawable } from './render'

export interface PlatformPreset {
  id: string; name: string; width: number; height: number; fps: number; videoBitrateMbps: number
  maxSeconds: number | null; codec: 'h264' | 'hevc'; safeTop: number; safeBottom: number
}

export const PLATFORMS = platformsJson as PlatformPreset[]
export const MASTER = PLATFORMS.find((p) => p.id === 'master')!

/** "master" means the project's own canvas and frame rate. */
export function resolvePreset(preset: PlatformPreset, project: Project): PlatformPreset {
  if (preset.id !== 'master') return preset
  const s = canvasSize(project)
  return { ...preset, width: s.width, height: s.height, fps: project.fps }
}

export type ReframeMode = 'blurFill' | 'fit' | 'fill'
export const REFRAME_MODES: ReframeMode[] = ['blurFill', 'fit', 'fill']

/** Draws a whole project frame (`src`, sw × sh) into an output of dw × dh. */
export function reframe(ctx: Ctx, src: Drawable, sw: number, sh: number, dw: number, dh: number, mode: ReframeMode): void {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.filter = 'none'; ctx.globalAlpha = 1
  if (sw === dw && sh === dh) { ctx.drawImage(src, 0, 0); ctx.restore(); return }
  const fit = Math.min(dw / sw, dh / sh), fill = Math.max(dw / sw, dh / sh)
  const centered = (s: number) => ctx.drawImage(src, (dw - sw * s) / 2, (dh - sh * s) / 2, sw * s, sh * s)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, dw, dh)
  if (mode === 'fill') centered(fill)
  else {
    if (mode === 'blurFill') {
      // The same picture, zoomed to fill, blurred and a little darker, behind the fitted one.
      const blur = 40 * Math.min(dw, dh) / 1080
      ctx.filter = `blur(${blur}px) brightness(0.88) saturate(1.1)`
      // Draw slightly larger so the blur doesn't darken the edges.
      const s = fill * 1.08
      ctx.drawImage(src, (dw - sw * s) / 2, (dh - sh * s) / 2, sw * s, sh * s)
      ctx.filter = 'none'
    }
    centered(fit)
  }
  ctx.restore()
}

/** Seconds over the platform's limit, if any. */
export const overLimit = (p: PlatformPreset, seconds: number) => (p.maxSeconds && seconds > p.maxSeconds + 0.01 ? seconds - p.maxSeconds : 0)
