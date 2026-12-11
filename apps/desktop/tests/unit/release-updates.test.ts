import { describe, expect, it } from 'vitest'
import { installerForRelease, RELEASES } from '../../src/releaseUpdates'

const tag = 'v0.10.0'
const mac = 'Filmify-0.10.0-arm64.dmg'
const windows = 'Filmify-Setup-0.10.0-x64.exe'
const asset = (name: string) => ({ name, state: 'uploaded', browser_download_url: `${RELEASES}/download/${tag}/${name}` })
const published = { tag_name: tag, draft: false, prerelease: false, assets: [asset(mac), asset(windows)] }

describe('release installers', () => {
  it('compares numeric versions and selects the exact installer for this platform and architecture', () => {
    expect(installerForRelease(published, '0.9.12', 'darwin', 'arm64')).toEqual({
      state: 'available', version: '0.10.0', url: asset(mac).browser_download_url
    })
    expect(installerForRelease(published, '0.9.12', 'win32', 'x64')).toEqual({
      state: 'available', version: '0.10.0', url: asset(windows).browser_download_url
    })
    expect(installerForRelease(published, '0.10.0', 'darwin', 'arm64').state).toBe('current')
    expect(installerForRelease(published, '1.0.0', 'darwin', 'arm64').state).toBe('current')
    expect(installerForRelease(published, '0.9.12', 'darwin', 'x64').state).toBe('unavailable')
  })

  it('keeps the button hidden for drafts, prereleases, incomplete installers, and unrelated downloads', () => {
    for (const release of [
      { ...published, draft: true }, { ...published, prerelease: true },
      { ...published, tag_name: 'v0.10.0-beta.1' }, { ...published, assets: [{ ...asset(mac), state: 'new' }] },
      { ...published, assets: [{ ...asset(mac), browser_download_url: `https://example.org/${mac}` }] }
    ]) expect(installerForRelease(release, '0.9.12', 'darwin', 'arm64').state).toBe('unavailable')
  })
})
