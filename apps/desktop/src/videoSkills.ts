export type SkillMediaKind = 'video' | 'audio' | 'image'

export type SkillEntry =
  | { kind: SkillMediaKind; id: string; title: string; path: string; bytes: number; blob?: string }
  | { kind: 'reference'; id: string; title: string; author: string; category: string; tags: string[]; searchText?: string; original: string; prompt?: string; remake?: string }

export type VideoSkill = {
  id: string
  name: string
  source: { kind: 'github'; repo: string; revision: string } | { kind: 'folder'; root: string }
  entries: SkillEntry[]
  limited?: boolean
  referencesOnly?: boolean
}

export function parseSkillRepo(input: string): string | undefined {
  const value = input.trim()
  const parts = /^(?:(?:https:\/\/)?github\.com\/)?([\w-]+)\/([\w.-]+?)\/?$/i.exec(value)
  if (!parts || parts[1].length > 39) return
  const repo = parts[2].replace(/\.git$/i, '')
  if (repo === '.' || repo === '..' || !repo || repo.length > 100) return
  return `${parts[1]}/${repo}`
}

export const encodeSkillPath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
