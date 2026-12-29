/**
 * Generates gitignored `electron/runtime-config.json` right before packaging
 * the Windows Electron `.exe` so `electron-updater` and Desktop Google OAuth
 * can access their runtime tokens inside installed builds without committing
 * any secrets to Git.
 */

'use strict'

const fs = require('node:fs')
const path = require('node:path')

const rootDir = path.resolve(__dirname, '..')
const outputPath = path.join(rootDir, 'electron', 'runtime-config.json')

function readLocalDotEnv() {
  const envPath = path.join(rootDir, '.env')
  const map = {}
  if (!fs.existsSync(envPath)) return map
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const key = line.slice(0, eqIdx).trim()
    let val = line.slice(eqIdx + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (key) map[key] = val
  }
  return map
}

const fileEnv = readLocalDotEnv()
const pick = (...keys) => {
  for (const k of keys) {
    const v = String(process.env[k] || fileEnv[k] || '').trim()
    if (v) return v
  }
  return ''
}

const config = {
  ghUpdateToken: pick('GH_UPDATE_TOKEN', 'VITE_GH_READ_TOKEN'),
  googleDesktopClientId: pick('VITE_GOOGLE_DESKTOP_CLIENT_ID'),
  googleDesktopClientSecret: pick('VITE_GOOGLE_DESKTOP_CLIENT_SECRET'),
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, JSON.stringify(config, null, 2) + '\n', 'utf8')
console.log(
  `Wrote electron/runtime-config.json (updateToken=${config.ghUpdateToken ? 'set' : 'missing'}, desktopClientId=${config.googleDesktopClientId ? 'set' : 'missing'}).`,
)
