import { app, ipcMain, net, shell } from 'electron'
import { installerForRelease, LATEST_RELEASE, UPDATE_INTERVAL, type UpdateStatus } from '../releaseUpdates'

const RETRY_INTERVAL = 60_000

export function registerReleaseUpdates(skipAutomatic: boolean) {
  let last = 0
  let status: UpdateStatus = { state: 'unavailable' }
  let downloadURL: string | undefined
  let request: Promise<UpdateStatus> | undefined

  async function check(): Promise<UpdateStatus> {
    downloadURL = undefined
    try {
      const response = await net.fetch(LATEST_RELEASE, {
        redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Accept: 'application/vnd.github+json' }
      })
      if (!response.ok) return { state: 'unavailable' }
      const release: unknown = await response.json()
      const releaseUpdate = installerForRelease(release, app.getVersion(), process.platform, process.arch)
      if (releaseUpdate.state !== 'available') return releaseUpdate
      downloadURL = releaseUpdate.url
      return { state: 'available', version: releaseUpdate.version }
    } catch { return { state: 'unavailable' } }
  }

  ipcMain.handle('releases:check', (_event, manual = false): Promise<UpdateStatus> | UpdateStatus => {
    if (skipAutomatic && manual !== true) return { state: 'unavailable' }
    if (request) return request
    const age = Date.now() - last
    if (age < (manual === true || status.state === 'unavailable' ? RETRY_INTERVAL : UPDATE_INTERVAL)) return status
    request = check().then((next) => {
      last = Date.now()
      status = next
      return next
    }).finally(() => { request = undefined })
    return request
  })
  ipcMain.handle('releases:download', async () => {
    if (!downloadURL) return false
    await shell.openExternal(downloadURL)
    return true
  })
}
