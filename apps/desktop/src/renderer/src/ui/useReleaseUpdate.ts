import { useEffect, useRef, useState } from 'react'
import { UPDATE_INTERVAL, type UpdateStatus } from '../../../releaseUpdates'

export function useReleaseUpdate() {
  const [update, setUpdate] = useState<string>()
  const [notice, setNotice] = useState<'checking' | 'current' | 'unavailable' | 'downloadError'>()
  const mounted = useRef(false)
  const apply = (status: UpdateStatus) => {
    setUpdate(status.state === 'available' ? status.version : undefined)
  }
  useEffect(() => {
    mounted.current = true
    let live = true
    const refresh = () => { void window.api.checkRelease().then((status) => { if (live) apply(status) }).catch(() => undefined) }
    refresh()
    const interval = setInterval(refresh, UPDATE_INTERVAL)
    return () => { live = false; mounted.current = false; clearInterval(interval) }
  }, [])

  useEffect(() => {
    if (!notice || notice === 'checking') return
    const hide = setTimeout(() => setNotice(undefined), 5500)
    return () => clearTimeout(hide)
  }, [notice])

  const check = async () => {
    if (notice === 'checking') return
    setNotice('checking')
    try {
      const status = await window.api.checkRelease(true)
      if (!mounted.current) return
      apply(status)
      setNotice(status.state === 'available' ? undefined : status.state)
    } catch { if (mounted.current) setNotice('unavailable') }
  }

  const download = async () => {
    try {
      if (await window.api.downloadRelease()) return
    } catch { /* The error message below also covers a missing installer. */ }
    if (mounted.current) setNotice('downloadError')
  }

  return { update, notice, check, download }
}
