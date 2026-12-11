import { app, BrowserWindow, dialog, ipcMain, net } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream, promises as fs } from 'node:fs'
import { basename, extname, join, relative } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { encodeSkillPath, parseSkillRepo, type SkillEntry, type SkillMediaKind, type VideoSkill } from '../videoSkills'

const MAX_JSON = 12 * 1024 * 1024
const MAX_MEDIA = 256 * 1024 * 1024
const MAX_ENTRIES = 2_000
const MAX_SKILLS = 24
const referenceManifest = 'data/videos.json'
const skipFolders = new Set(['node_modules', 'vendor', '__MACOSX'])
const shaPattern = /^[a-f0-9]{40}$/
type MediaEntry = Extract<SkillEntry, { path: string }>
type TreeItem = { path: string; type: string; mode: string; sha: string; size?: number }

function mediaKind(path: string): SkillMediaKind | undefined {
  const ext = extname(path).toLowerCase()
  if (['.mp4', '.m4v', '.webm', '.mov', '.mkv'].includes(ext)) return 'video'
  if (['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac'].includes(ext)) return 'audio'
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return 'image'
}

function visiblePath(path: string) {
  return path.length <= 1024 && path.split('/').every((part) => part && !part.startsWith('.') && !part.includes('\\') && !skipFolders.has(part))
}

function httpsLink(input: unknown) {
  if (typeof input !== 'string' || input.length > 1600) return
  try {
    const url = new URL(input)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { return }
}

function references(data: unknown, source: VideoSkill['source']): SkillEntry[] {
  if (!Array.isArray(data)) return []
  const entries = new Map<string, SkillEntry>()
  for (const row of data.slice(0, MAX_ENTRIES)) {
    if (!row || typeof row.slug !== 'string' || !/^[\w-]{1,160}$/.test(row.slug)) continue
    const original = httpsLink(row.post_url)
    if (!original) continue
    const id = `ref:${row.slug}`
    const author = typeof row.author === 'string' ? row.author.slice(0, 160) : ''
    const category = typeof row.category === 'string' ? row.category.slice(0, 80) : ''
    const name = typeof row.title === 'string' ? row.title.trim().slice(0, 240) : ''
    const tags = [row.topic_tags, row.tech_tags].flatMap((group) =>
      Array.isArray(group) ? group.filter((tag): tag is string => typeof tag === 'string').slice(0, 24).map((tag) => tag.slice(0, 80)) : [])
    const prompt = source.kind === 'github' && typeof row.prompt === 'string' && row.prompt.trim()
      ? `https://github.com/${source.repo}/blob/${source.revision}/prompts/${row.slug}.md` : undefined
    const searchText = typeof row.prompt === 'string' ? row.prompt.slice(0, 1600) : undefined
    entries.set(id, { id, kind: 'reference', title: name || row.slug, author, category, tags, searchText, original, prompt,
      remake: row.has_remake === true ? httpsLink(row.skillry_url) : undefined })
  }
  return [...entries.values()]
}

function rawURL(repo: string, revision: string, path: string) {
  return `https://raw.githubusercontent.com/${repo}/${revision}/${encodeSkillPath(path)}`
}

class GitHubRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

async function request(url: string, timeout = 20_000) {
  const response = await net.fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': 'Filmify/VideoSkills' }
  })
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) throw new GitHubRequestError(response.status, 'GitHub is rate-limiting requests or access is restricted. Try again later or install a local folder.')
    if (response.status === 404) throw new GitHubRequestError(404, 'GitHub could not find this public repository or file.')
    throw new GitHubRequestError(response.status, `GitHub returned HTTP ${response.status}.`)
  }
  if (!response.body) throw new Error('GitHub returned an empty response.')
  return response.body
}

async function* limitedChunks(stream: ReadableStream<Uint8Array>, max: number) {
  let size = 0
  const reader = stream.getReader()
  try {
    for (;;) {
      const result = await reader.read()
      if (result.done) break
      size += result.value.byteLength
      if (size > max) throw new Error('This skill file exceeds the download limit.')
      yield Buffer.from(result.value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

async function remoteText(url: string, max: number): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of limitedChunks(await request(url), max)) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function remoteJSON(url: string): Promise<unknown> {
  return JSON.parse(await remoteText(url, MAX_JSON))
}

function asset(path: string, bytes: number, blob?: string): MediaEntry | undefined {
  const kind = mediaKind(path)
  if (!kind || !Number.isSafeInteger(bytes) || bytes <= 0) return
  return { id: `file:${path}`, kind, title: basename(path), path, bytes, blob }
}

async function fromGitHub(input: string): Promise<VideoSkill> {
  const repo = typeof input === 'string' && parseSkillRepo(input)
  if (!repo) throw new Error('Enter a public GitHub repository URL or owner/repository.')
  try {
    return await fromRepositoryTree(repo)
  } catch (error) {
    if (!(error instanceof GitHubRequestError) || ![403, 429].includes(error.status)) throw error
    // Public commit feeds and raw manifests also serve collections without a tree API request.
    const skill = await fromReferenceManifest(repo).catch(() => undefined)
    if (skill) return skill
    throw error
  }
}

async function fromReferenceManifest(repo: string): Promise<VideoSkill | undefined> {
  const feed = await remoteText(`https://github.com/${repo}/commits/HEAD.atom`, 512 * 1024)
  const revision = feed.match(/<id>tag:github\.com,2008:Grit::Commit\/([a-f0-9]{40})<\/id>/)?.[1]
  if (!revision) return
  const source = { kind: 'github' as const, repo, revision }
  const entries = references(await remoteJSON(rawURL(repo, revision, referenceManifest)), source)
  if (entries.length) return { id: `github:${repo.toLowerCase()}`, name: repo, source, entries, referencesOnly: true }
}

async function fromRepositoryTree(repo: string): Promise<VideoSkill> {
  const api = `https://api.github.com/repos/${repo}`
  const commits = await remoteJSON(`${api}/commits?per_page=1`) as { sha?: string; commit?: { tree?: { sha?: string } } }[]
  const revision = commits?.[0]?.sha
  const treeSHA = commits?.[0]?.commit?.tree?.sha
  if (!revision || !treeSHA || !shaPattern.test(revision) || !shaPattern.test(treeSHA)) throw new Error('The GitHub repository has no readable commit.')
  const tree = await remoteJSON(`${api}/git/trees/${treeSHA}?recursive=1`) as { tree?: TreeItem[]; truncated?: boolean }
  if (!Array.isArray(tree.tree)) throw new Error('GitHub did not return a file list.')
  const files = tree.tree.filter((file) => file.type === 'blob' && file.mode !== '120000' && typeof file.path === 'string' && visiblePath(file.path))
  const source = { kind: 'github' as const, repo, revision }
  const manifest = files.find((file) => file.path === referenceManifest)
  const refs = manifest ? references(await remoteJSON(rawURL(repo, revision, manifest.path)), source) : []
  const entries: SkillEntry[] = [...refs]
  for (const file of files) {
    if (!file.size || !shaPattern.test(file.sha)) continue
    const item = asset(file.path, file.size, file.sha)
    if (item) entries.push(item)
  }
  return { id: `github:${repo.toLowerCase()}`, name: repo, source, entries: entries.slice(0, MAX_ENTRIES), limited: tree.truncated || entries.length > MAX_ENTRIES }
}

async function fromFolder(path: string): Promise<VideoSkill> {
  const root = await fs.realpath(path)
  const source = { kind: 'folder' as const, root }
  const entries: SkillEntry[] = []
  let visited = 0
  let limited = false
  const walk = async (folder: string, depth: number) => {
    if (depth > 12) { limited = true; return }
    for await (const file of await fs.opendir(folder)) {
      if (entries.length >= MAX_ENTRIES || ++visited > 24_000) { limited = true; break }
      const full = join(folder, file.name)
      const rel = relative(root, full).split('\\').join('/')
      if (!visiblePath(rel) || file.isSymbolicLink()) continue
      if (file.isDirectory()) await walk(full, depth + 1)
      else if (file.isFile()) {
        if (rel === referenceManifest) {
          if ((await fs.stat(full)).size <= MAX_JSON) {
            const parsed = JSON.parse(await fs.readFile(full, 'utf8'))
            entries.push(...references(parsed, source).slice(0, MAX_ENTRIES - entries.length))
          } else limited = true
        } else if (mediaKind(rel)) {
          const item = asset(rel, (await fs.stat(full)).size)
          if (item) entries.push(item)
        }
      }
    }
  }
  await walk(root, 0)
  return { id: `folder:${createHash('sha256').update(root).digest('hex')}`, name: basename(root), source, entries, limited }
}

async function cachedMedia(skill: VideoSkill, entry: MediaEntry): Promise<string> {
  if (skill.source.kind === 'folder') {
    const path = join(skill.source.root, entry.path)
    if (await fs.realpath(path).catch(() => '') !== path || !(await fs.stat(path)).isFile()) {
      throw new Error('This local skill file moved. Reinstall its folder to refresh the library.')
    }
    return path
  }
  if (!entry.blob || entry.bytes > MAX_MEDIA) throw new Error('For files over 256 MB, install a local copy of the skill folder.')
  const dir = join(app.getPath('userData'), 'video-skill-media', entry.blob)
  const path = join(dir, basename(entry.path))
  if ((await fs.stat(path).catch(() => null))?.size === entry.bytes) return path
  const stream = await request(rawURL(skill.source.repo, skill.source.revision, entry.path), 120_000)
  const part = join(dir, `.${randomUUID()}.part`)
  const hash = createHash('sha1').update(`blob ${entry.bytes}\0`)
  async function* verified() {
    for await (const chunk of limitedChunks(stream, entry.bytes)) {
      if (chunk.subarray(0, 43).toString().startsWith('version https://git-lfs.github.com/spec/v1')) {
        throw new Error('This repo stores the file in Git LFS. Install a local folder containing the actual media file.')
      }
      hash.update(chunk)
      yield chunk
    }
    if (hash.digest('hex') !== entry.blob) throw new Error('The downloaded file did not match the installed revision.')
  }
  try {
    await fs.mkdir(dir, { recursive: true })
    await pipeline(Readable.from(verified()), createWriteStream(part, { flags: 'wx' }))
    await fs.rename(part, path)
    return path
  } finally { await fs.rm(part, { force: true }) }
}

export function registerVideoSkills() {
  const path = join(app.getPath('userData'), 'video-skills.json')
  const load = async (): Promise<VideoSkill[]> => {
    const data = await fs.readFile(path, 'utf8').catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return '[]'
      throw e
    })
    return JSON.parse(data)
  }
  let pending: Promise<unknown> = Promise.resolve()
  const update = (change: (catalog: VideoSkill[]) => VideoSkill[]) => {
    const write = pending.then(async () => {
      const catalog = change(await load())
      if (catalog.length > MAX_SKILLS) throw new Error(`Remove a collection before installing more than ${MAX_SKILLS} skills.`)
      const part = `${path}.tmp`
      await fs.mkdir(app.getPath('userData'), { recursive: true })
      await fs.writeFile(part, JSON.stringify(catalog))
      await fs.rename(part, path)
      return catalog
    })
    pending = write.catch(() => undefined)
    return write
  }
  const install = (skill: VideoSkill) => update((catalog) => [skill, ...catalog.filter((item) => item.id !== skill.id)])
  ipcMain.handle('skills:list', () => load())
  ipcMain.handle('skills:github', async (_event, input: string) => install(await fromGitHub(input)))
  ipcMain.handle('skills:folder', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options = { properties: ['openDirectory' as const] }
    const result = await (owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options))
    return result.canceled || !result.filePaths[0] ? null : install(await fromFolder(result.filePaths[0]))
  })
  ipcMain.handle('skills:remove', (_event, skillId: string) => update((catalog) => catalog.filter((skill) => skill.id !== skillId)))
  ipcMain.handle('skills:media', async (_event, skillId: string, entryId: string) => {
    const skill = (await load()).find((entry) => entry.id === skillId)
    const entry = skill?.entries.find((item) => item.id === entryId)
    if (!skill || !entry || entry.kind === 'reference') throw new Error('This skill media entry is unavailable.')
    return cachedMedia(skill, entry)
  })
}
