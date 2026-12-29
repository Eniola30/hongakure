/**
 * Electron main process for Hongakure (Windows desktop app).
 *
 * - Registers privileged custom protocol `app://hongakure` to serve `dist/`
 *   locally so IndexedDB, localStorage, root-relative assets, and pdf.js
 *   workers stay anchored to one permanent origin across updates.
 * - Opens a clean, resizable 1280x800 native window titled "Hongakure" with
 *   the default menu bar hidden and Hongakure's pixel book icon applied.
 * - Wires Google Drive OAuth PKCE + safeStorage IPC handlers via `googleAuth.cjs`.
 * - Runs `electron-updater` against private GitHub Releases (`Eniola30/hongakure`)
 *   using read-only `GH_UPDATE_TOKEN` and notifies the renderer when ready.
 */

'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { app, BrowserWindow, Menu, ipcMain, protocol, safeStorage, shell } = require('electron')
const { autoUpdater } = require('electron-updater')
const { registerGoogleAuthIpc } = require('./googleAuth.cjs')

const APP_SCHEME = 'app'
const APP_HOST = 'hongakure'
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`

const UPDATER_IPC_CHANNELS = Object.freeze({
  GET_STATE: 'hongakure:updater:get-state',
  CHECK: 'hongakure:updater:check',
  INSTALL: 'hongakure:updater:install',
  STATUS_EVENT: 'hongakure:updater:status',
})

const GITHUB_REPO_OWNER = 'Eniola30'
const GITHUB_REPO_NAME = 'hongakure'

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}

// Must be called before app.whenReady() so app://hongakure behaves like a secure web origin.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

/**
 * Loads optional local `.env` (dev) and build-injected `electron/runtime-config.json` (packaged .exe)
 * without overwriting already-defined `process.env` variables.
 */
function hydrateRuntimeEnv() {
  // 1. Optional build-time runtime config (gitignored, generated during CI/local Electron builds)
  const runtimeCfgPath = path.join(__dirname, 'runtime-config.json')
  try {
    if (fs.existsSync(runtimeCfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(runtimeCfgPath, 'utf8'))
      if (cfg && typeof cfg === 'object') {
        if (!process.env.GH_UPDATE_TOKEN && typeof cfg.ghUpdateToken === 'string' && cfg.ghUpdateToken.trim()) {
          process.env.GH_UPDATE_TOKEN = cfg.ghUpdateToken.trim()
        }
        if (
          !process.env.VITE_GOOGLE_DESKTOP_CLIENT_ID &&
          typeof cfg.googleDesktopClientId === 'string' &&
          cfg.googleDesktopClientId.trim()
        ) {
          process.env.VITE_GOOGLE_DESKTOP_CLIENT_ID = cfg.googleDesktopClientId.trim()
        }
        if (
          !process.env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET &&
          typeof cfg.googleDesktopClientSecret === 'string' &&
          cfg.googleDesktopClientSecret.trim()
        ) {
          process.env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET = cfg.googleDesktopClientSecret.trim()
        }
      }
    }
  } catch {
    /* Ignore malformed runtime config. */
  }

  // 2. Local `.env` file when running unpacked in development
  if (!app.isPackaged) {
    const envPath = path.join(__dirname, '..', '.env')
    try {
      if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line || line.startsWith('#')) continue
          const eqIdx = line.indexOf('=')
          if (eqIdx <= 0) continue
          const key = line.slice(0, eqIdx).trim()
          let value = line.slice(eqIdx + 1).trim()
          if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
          ) {
            value = value.slice(1, -1)
          }
          if (key && !(key in process.env)) {
            process.env[key] = value
          }
        }
      }
    } catch {
      /* Ignore local .env read errors. */
    }
  }
}

function getDistDirectory() {
  return path.resolve(__dirname, '..', 'dist')
}

function resolveWindowIconPath() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'dist', 'icon-512.png'),
    path.join(__dirname, '..', 'public', 'icon-512.png'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return undefined
}

function registerAppProtocol() {
  const distDir = getDistDirectory()
  const distPrefix = distDir.endsWith(path.sep) ? distDir : `${distDir}${path.sep}`

  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url)
      let pathname = decodeURIComponent(reqUrl.pathname || '/')
      if (pathname === '/' || pathname === '') {
        pathname = '/index.html'
      }

      const relativePath = pathname.replace(/^\/+/, '')
      let targetPath = path.resolve(distDir, relativePath)

      // Strict path traversal guard
      if (targetPath !== distDir && !targetPath.startsWith(distPrefix)) {
        return new Response('Forbidden', { status: 403 })
      }

      // Directory or SPA route fallback -> dist/index.html
      let stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null
      if (!stat || stat.isDirectory()) {
        if (!path.extname(relativePath)) {
          targetPath = path.join(distDir, 'index.html')
          stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null
        }
      }

      if (!stat || !stat.isFile()) {
        return new Response('Not Found', { status: 404 })
      }

      const ext = path.extname(targetPath).toLowerCase()
      const contentType = MIME_TYPES[ext] || 'application/octet-stream'
      const data = await fs.promises.readFile(targetPath)

      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      })
    } catch (err) {
      return new Response(`Internal Protocol Error: ${err?.message || err}`, { status: 500 })
    }
  })
}

let mainWindow = null
let updaterState = {
  status: 'idle', // 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error'
  version: '',
  percent: 0,
  message: '',
}

function broadcastUpdaterState(patch) {
  updaterState = { ...updaterState, ...patch }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(UPDATER_IPC_CHANNELS.STATUS_EVENT, updaterState)
  }
}

function setupAutoUpdater() {
  ipcMain.removeHandler?.(UPDATER_IPC_CHANNELS.GET_STATE)
  ipcMain.removeHandler?.(UPDATER_IPC_CHANNELS.CHECK)
  ipcMain.removeHandler?.(UPDATER_IPC_CHANNELS.INSTALL)

  ipcMain.handle(UPDATER_IPC_CHANNELS.GET_STATE, () => updaterState)

  ipcMain.handle(UPDATER_IPC_CHANNELS.INSTALL, () => {
    if (updaterState.status === 'downloaded') {
      setImmediate(() => {
        autoUpdater.quitAndInstall(false, true)
      })
      return { ok: true }
    }
    return { ok: false, reason: 'No downloaded update ready.' }
  })

  const ghUpdateToken = String(
    process.env.GH_UPDATE_TOKEN || process.env.VITE_GH_READ_TOKEN || '',
  ).trim()

  ipcMain.handle(UPDATER_IPC_CHANNELS.CHECK, async () => {
    if (!app.isPackaged || !ghUpdateToken) {
      return { ok: false, reason: 'Auto-updater is only active in packaged builds with GH_UPDATE_TOKEN.' }
    }
    try {
      await autoUpdater.checkForUpdates()
      return { ok: true }
    } catch (err) {
      return { ok: false, message: err?.message || String(err) }
    }
  })

  if (!app.isPackaged) {
    return
  }

  if (!ghUpdateToken) {
    return
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  // Unsigned Windows NSIS builds do not carry an Authenticode certificate
  autoUpdater.verifyUpdateCodeSignature = () => Promise.resolve(null)

  autoUpdater.setFeedURL({
    provider: 'github',
    owner: GITHUB_REPO_OWNER,
    repo: GITHUB_REPO_NAME,
    private: true,
    token: ghUpdateToken,
  })

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdaterState({ status: 'checking', message: '' })
  })

  autoUpdater.on('update-available', (info) => {
    broadcastUpdaterState({
      status: 'available',
      version: String(info?.version || ''),
      percent: 0,
      message: '',
    })
  })

  autoUpdater.on('update-not-available', () => {
    broadcastUpdaterState({ status: 'not-available', percent: 0, message: '' })
  })

  autoUpdater.on('download-progress', (progress) => {
    broadcastUpdaterState({
      status: 'downloading',
      percent: Math.round(Number(progress?.percent) || 0),
    })
  })

  autoUpdater.on('update-downloaded', (info) => {
    broadcastUpdaterState({
      status: 'downloaded',
      version: String(info?.version || updaterState.version || ''),
      percent: 100,
      message: '',
    })
  })

  autoUpdater.on('error', (err) => {
    broadcastUpdaterState({
      status: 'error',
      message: err?.message || 'Could not check for updates.',
    })
  })

  // Check silently shortly after window launch so initial paint stays instant
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {
      /* Offline or transient GitHub error — silently ignored until next launch. */
    })
  }, 4000)
}

function createMainWindow() {
  const iconPath = resolveWindowIconPath()

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    resizable: true,
    title: 'Hongakure',
    backgroundColor: '#fff4f8',
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })

  // Hide default browser menu bar
  Menu.setApplicationMenu(null)
  win.setMenuBarVisibility(false)

  // Keep the native window title consistently branded as Hongakure
  win.on('page-title-updated', (event) => {
    event.preventDefault()
    win.setTitle('Hongakure')
  })

  // Open external links safely in the user's system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {})
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL
    const allowedPrefix = devUrl ? new URL(devUrl).origin : APP_ORIGIN
    if (!url.startsWith(allowedPrefix)) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {})
      }
    }
  })

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (!app.isPackaged && devServerUrl) {
    win.loadURL(devServerUrl)
  } else {
    win.loadURL(`${APP_ORIGIN}/`)
  }

  mainWindow = win
  return win
}

const singleInstanceLock = app.requestSingleInstanceLock()
if (!singleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    hydrateRuntimeEnv()
    registerAppProtocol()
    registerGoogleAuthIpc(ipcMain, { app, safeStorage, shell })
    setupAutoUpdater()
    createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
