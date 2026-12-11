export const RELEASES = 'https://github.com/ssmugdho7/filmify/releases'
export const LATEST_RELEASE = 'https://api.github.com/repos/ssmugdho7/filmify/releases/latest'
export const UPDATE_INTERVAL = 4 * 60 * 60 * 1000

export type UpdateStatus =
  | { state: 'available'; version: string }
  | { state: 'current' | 'unavailable' }

const numberParts = (tag: string) => /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag)?.slice(1).map(Number)
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export function installerForRelease(release: unknown, installed: string, platform: string, arch: string):
{ state: 'available'; version: string; url: string } | { state: 'current' | 'unavailable' } {
  if (!object(release) || release.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string') return { state: 'unavailable' }
  const version = numberParts(release.tag_name), current = numberParts(installed)
  if (!version || !current || ![...version, ...current].every(Number.isSafeInteger)) return { state: 'unavailable' }
  const difference = version.findIndex((part, index) => part !== current[index])
  if (difference < 0 || version[difference] < current[difference]) return { state: 'current' }
  if (!['arm64', 'x64'].includes(arch)) return { state: 'unavailable' }
  const displayVersion = version.join('.')
  const filename = platform === 'darwin' ? `Filmify-${displayVersion}-${arch}.dmg` :
    platform === 'win32' ? `Filmify-Setup-${displayVersion}-${arch}.exe` : undefined
  if (!filename || !Array.isArray(release.assets)) return { state: 'unavailable' }
  const url = `${RELEASES}/download/${release.tag_name}/${filename}`
  const found = release.assets.some((asset) => object(asset) && asset.state === 'uploaded' &&
    asset.name === filename && asset.browser_download_url === url)
  return found ? { state: 'available', version: displayVersion, url } : { state: 'unavailable' }
}
