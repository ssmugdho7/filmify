import { expect, it } from 'vitest'
import { newClip, newProject, rgba, solidContent } from '@engine/model'
import { expandGroups, planSelectionMove } from '@engine/selection'

const clip = (start: number, duration = 1, groupId?: string) => newClip(solidContent(rgba(0, 0, 0)), start, duration, { groupId })

it('moves main-track clips as a group and shifts linked overlays by the same amount', () => {
  const project = newProject()
  const a = clip(0, 1, 'group'), b = clip(1, 1, 'group'), c = clip(2, 3), overlay = clip(0.2, 1, 'group')
  project.tracks[0].clips = [a, b, c]
  project.tracks[1].clips = [overlay]
  const ids = expandGroups([a, b, c, overlay], [b.id])
  const after = planSelectionMove(project, ids, 4)
  expect(after.get(c.id)).toBe(0)
  expect(after.get(a.id)).toBe(3)
  expect(after.get(b.id)).toBe(4)
  expect(after.get(overlay.id)).toBe(3.2)
  expect(planSelectionMove(project, ids, -10).size).toBe(0)
})

it('preserves the gap between selected main-track clips when a compatible insertion exists', () => {
  const project = newProject()
  const a = clip(0), b = clip(1), c = clip(2), d = clip(3)
  project.tracks[0].clips = [a, b, c, d]
  const after = planSelectionMove(project, [a.id, c.id], 1.2)
  expect(after.get(b.id)).toBe(0)
  expect(after.get(a.id)).toBe(1)
  expect(after.get(d.id)).toBe(2)
  expect(after.get(c.id)).toBe(3)
})
