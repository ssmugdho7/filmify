import { isMainTrack, locate, packMain } from './edit'
import { clipEnd, contentValue, type Clip, type Project } from './model'

export function orderedClips(project: Project): Clip[] {
  return project.tracks.flatMap((track) => [...track.clips].sort((a, b) => a.start - b.start))
}

export function expandGroups(clips: Clip[], ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  const groups = new Set(clips.filter((clip) => wanted.has(clip.id) && clip.groupId).map((clip) => clip.groupId))
  const existing = new Set(clips.map((clip) => clip.id))
  return [...new Set([...ids.filter((id) => existing.has(id)), ...clips.filter((clip) => groups.has(clip.groupId)).map((clip) => clip.id)])]
}

export function selectedRange(order: readonly string[], anchor: string | undefined, end: string): string[] {
  const from = anchor === undefined ? -1 : order.indexOf(anchor)
  const to = order.indexOf(end)
  return from < 0 || to < 0 ? [end] : order.slice(Math.min(from, to), Math.max(from, to) + 1)
}

/** The main track is magnetic. Move it only to an insertion boundary that preserves all selected offsets. */
export function planSelectionMove(project: Project, ids: readonly string[], requestedDelta: number): Map<string, number> {
  const moving = new Set(ids)
  const clips = project.tracks.flatMap((track) => track.clips.filter((clip) => moving.has(clip.id)))
  if (!clips.length) return new Map()
  const minDelta = -Math.min(...clips.map((clip) => clip.start))
  let delta = Math.max(minDelta, requestedDelta)
  const starts = new Map<string, number>()
  const main = project.tracks.find((track) => track.kind === 'visual')
  const sorted = [...(main?.clips ?? [])].sort((a, b) => a.start - b.start)
  const selected = sorted.filter((clip) => moving.has(clip.id))
  const first = selected[0]
  if (first) {
    const rest = sorted.filter((clip) => !moving.has(clip.id))
    const boundaries = [0]
    for (const clip of rest) boundaries.push(boundaries[boundaries.length - 1] + clip.duration)
    const target = first.start + delta
    const candidates = boundaries.map((time, index) => ({ time, index }))
      .filter(({ time }) => time - first.start >= minDelta - 0.00001)
      .sort((a, b) => Math.abs(a.time - target) - Math.abs(b.time - target))
    const gaps = selected.slice(1).map((clip, index) => clip.start - clipEnd(selected[index]))
    let placement: { delta: number; positions: number[] } | undefined
    for (const candidate of candidates) {
      const positions = [candidate.index]
      let index = candidate.index
      for (const gap of gaps) {
        const next = boundaries[index] + gap
        while (index < rest.length && boundaries[index] < next - 0.00001) index++
        if (Math.abs(boundaries[index] - next) > 0.00001) break
        positions.push(index)
      }
      if (positions.length === selected.length) {
        placement = { delta: candidate.time - first.start, positions }
        break
      }
    }
    if (!placement || Math.abs(placement.delta) < 0.00001) return starts
    delta = placement.delta
    let time = 0, index = 0
    for (let slot = 0; slot <= rest.length; slot++) {
      while (placement.positions[index] === slot) time += selected[index++].duration
      const clip = rest[slot]
      if (!clip) break
      starts.set(clip.id, time)
      time += clip.duration
    }
  }
  if (Math.abs(delta) < 0.00001) return starts
  for (const clip of clips) starts.set(clip.id, Math.max(0, clip.start + delta))
  return starts
}

export function deleteClips(project: Project, ids: readonly string[]): void {
  const targets = new Set(ids)
  let ripple = false
  project.tracks.forEach((track, index) => {
    const remaining = track.clips.filter((clip) => !targets.has(clip.id))
    if (remaining.length === track.clips.length) return
    track.clips = remaining
    if (isMainTrack(project, index)) ripple = true
  })
  if (ripple) packMain(project)
}

export function removeMediaFromBin(project: Project, ids: readonly string[]): void {
  const inUse = new Set(project.media.map((item) => item.derivedFrom))
  for (const track of project.tracks) for (const { content } of track.clips) {
    inUse.add(contentValue(content, 'media'))
    inUse.add(contentValue(content, 'logo')?.mediaID)
    inUse.add(contentValue(content, 'visualizer')?.audioID)
    for (const id of contentValue(content, 'carousel')?.imageIDs ?? []) inUse.add(id)
  }
  const removed = new Set(ids)
  project.media = project.media.flatMap((item) => {
    if (!removed.has(item.id)) return [item]
    return inUse.has(item.id) ? [{ ...item, hiddenFromBin: true }] : []
  })
}

export function canGroup(clips: Clip[]): boolean {
  return clips.length > 1 && (!clips[0].groupId || clips.some((clip) => clip.groupId !== clips[0].groupId))
}

export function selectionUnlocked(project: Project, ids: readonly string[]): boolean {
  return ids.every((id) => {
    const found = locate(project, id)
    return found && !project.tracks[found.ti].isLocked
  })
}
