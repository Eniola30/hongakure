/**
 * Subtle pink pixel-styled update banner for native Hongakure wrappers.
 *
 * - Electron (Windows): `Update vX.Y.Z ready — Restart to install`
 * - Capacitor (Android): `Update ready — Tap to reload`
 * - Web: renders nothing.
 *
 * Uses static imports only (no dynamic import()).
 */

import { useEffect, useState } from 'react'
import {
  applyAndroidOtaUpdate,
  applyElectronUpdate,
  checkAndDownloadAndroidOtaUpdate,
  subscribeElectronUpdates,
} from './appUpdater.js'
import { isCapacitorAndroid, isElectronApp } from './platform.js'

export function UpdateBanner() {
  const [updateInfo, setUpdateInfo] = useState(null)
  const [applying, setApplying] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (isElectronApp()) {
      return subscribeElectronUpdates((info) => {
        if (info?.ready) {
          setDismissed(false)
          setUpdateInfo(info)
        }
      })
    }

    if (isCapacitorAndroid()) {
      let active = true
      const runCheck = () => {
        checkAndDownloadAndroidOtaUpdate().then((res) => {
          if (active && res?.ready && res?.bundle) {
            setDismissed(false)
            setUpdateInfo(res)
          }
        })
      }

      // Check shortly after launch (and again if device regains connectivity)
      const timer = setTimeout(runCheck, 2500)
      const onOnline = () => runCheck()
      window.addEventListener('online', onOnline)

      return () => {
        active = false
        clearTimeout(timer)
        window.removeEventListener('online', onOnline)
      }
    }

    return undefined
  }, [])

  if (!updateInfo?.ready || dismissed) {
    return null
  }

  const isElectron = updateInfo.platform === 'electron'
  const label = isElectron
    ? updateInfo.version
      ? `Update v${updateInfo.version} ready — Restart to install`
      : 'Update ready — Restart to install'
    : 'Update ready — Tap to reload'

  async function handleApply() {
    if (applying) return
    setApplying(true)
    try {
      if (isElectron) {
        await applyElectronUpdate()
      } else {
        await applyAndroidOtaUpdate(updateInfo.bundle)
      }
    } catch {
      setApplying(false)
    }
  }

  return (
    <aside className="app-update-banner" role="status" aria-live="polite">
      <button
        type="button"
        className="app-update-banner-action"
        disabled={applying}
        onClick={handleApply}
      >
        <span className="app-update-dot" aria-hidden="true" />
        <span>{applying ? (isElectron ? 'Restarting…' : 'Reloading…') : label}</span>
      </button>
      <button
        type="button"
        className="app-update-banner-dismiss"
        aria-label="Dismiss update notification"
        title="Later"
        disabled={applying}
        onClick={() => setDismissed(true)}
      >
        ×
      </button>
    </aside>
  )
}
