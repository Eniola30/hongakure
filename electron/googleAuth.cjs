/**
 * Electron main-process Google Drive OAuth 2.0 helper (Loopback PKCE + safeStorage).
 *
 * - Runs RFC 8252 loopback OAuth 2.0 Authorization Code flow with PKCE (S256) in
 *   the user's default system browser via `shell.openExternal` (never an embedded WebView).
 * - Requests strictly ONLY `https://www.googleapis.com/auth/drive.file`.
 * - Encrypts and persists the OAuth refresh token using Electron `safeStorage`
 *   (Windows DPAPI) inside `app.getPath('userData')`.
 * - Refreshes expired 1-hour access tokens silently in the background via
 *   `https://oauth2.googleapis.com/token`.
 *
 * Designed to be wired in Electron `main` via `registerGoogleAuthIpc(ipcMain, { app, safeStorage, shell })`.
 */

'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'
const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

const TOKEN_STORE_FILENAME = 'hongakure-google-auth.bin'
const LOOPBACK_CALLBACK_PATH = '/oauth2callback'
const AUTH_TIMEOUT_MS = 5 * 60 * 1000

const GOOGLE_AUTH_IPC_CHANNELS = Object.freeze({
  SIGN_IN: 'hongakure:google-auth:sign-in',
  REFRESH_TOKEN: 'hongakure:google-auth:refresh-token',
  GET_STATUS: 'hongakure:google-auth:get-status',
  SIGN_OUT: 'hongakure:google-auth:sign-out',
})

function generateCodeVerifier() {
  return crypto.randomBytes(32).toString('base64url')
}

function generateCodeChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url')
}

function generateState() {
  return crypto.randomBytes(24).toString('base64url')
}

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8')
  const bufB = Buffer.from(String(b || ''), 'utf8')
  if (bufA.length === 0 || bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function renderCallbackHtml({ ok, title, detail }) {
  const accent = ok ? '#d989aa' : '#c2526b'
  const safeTitle = String(title || '').replace(/[<>&"]/g, '')
  const safeDetail = String(detail || '').replace(/[<>&"]/g, '')
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle} — Hongakure</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #fff4f8; color: #3c2731; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 440px; background: #fffdf9; border: 2px solid ${accent}; border-radius: 12px; padding: 24px 28px; box-shadow: 0 6px 20px rgba(60, 39, 49, 0.08); text-align: center; }
    h1 { margin: 0 0 10px; font-size: 1.25rem; color: #4a2436; }
    p { margin: 0; line-height: 1.5; font-size: 0.95rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safeDetail}</p>
  </div>
</body>
</html>`
}

function createAuthError(message, code = 'ELECTRON_OAUTH_ERROR') {
  const err = new Error(message)
  err.code = code
  return err
}

function resolveDesktopCredentials(options = {}) {
  const clientId = String(
    process.env.VITE_GOOGLE_DESKTOP_CLIENT_ID || options.clientId || '',
  ).trim()
  const clientSecret = String(
    process.env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET || options.clientSecret || '',
  ).trim()

  if (!clientId || !clientSecret) {
    throw createAuthError(
      'Desktop Google OAuth credentials are missing. Set VITE_GOOGLE_DESKTOP_CLIENT_ID and VITE_GOOGLE_DESKTOP_CLIENT_SECRET in your .env file.',
      'MISSING_DESKTOP_CREDENTIALS',
    )
  }

  return { clientId, clientSecret }
}

function createGoogleAuthController({ app, safeStorage, shell, fetchImpl = globalThis.fetch }) {
  if (!app || !safeStorage || !shell) {
    throw new Error('createGoogleAuthController requires Electron { app, safeStorage, shell }.')
  }

  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch
  let cachedAccessToken = ''
  let cachedExpiresAt = 0
  let activeAuthCancel = null
  let pendingRefreshPromise = null

  function getTokenStorePath() {
    return path.join(app.getPath('userData'), TOKEN_STORE_FILENAME)
  }

  function isEncryptionAvailable() {
    try {
      return Boolean(
        safeStorage &&
          typeof safeStorage.isEncryptionAvailable === 'function' &&
          safeStorage.isEncryptionAvailable(),
      )
    } catch {
      return false
    }
  }

  function saveRefreshToken(refreshToken) {
    if (!refreshToken) return
    if (!isEncryptionAvailable()) {
      throw createAuthError(
        'OS secure storage (Electron safeStorage) is unavailable; refusing to save Google refresh token in plaintext.',
        'SAFE_STORAGE_UNAVAILABLE',
      )
    }
    const encrypted = safeStorage.encryptString(String(refreshToken))
    const payload = JSON.stringify({
      version: 1,
      format: 'safeStorage',
      data: encrypted.toString('base64'),
      updatedAt: Date.now(),
    })
    const targetPath = getTokenStorePath()
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.writeFileSync(targetPath, payload, { encoding: 'utf8', mode: 0o600 })
  }

  function readRefreshToken() {
    const targetPath = getTokenStorePath()
    if (!fs.existsSync(targetPath)) return ''
    try {
      const raw = fs.readFileSync(targetPath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed?.format !== 'safeStorage' || typeof parsed?.data !== 'string' || !parsed.data) {
        return ''
      }
      if (!isEncryptionAvailable()) return ''
      const encryptedBuf = Buffer.from(parsed.data, 'base64')
      return safeStorage.decryptString(encryptedBuf).trim()
    } catch {
      return ''
    }
  }

  function deleteRefreshToken() {
    const targetPath = getTokenStorePath()
    try {
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath)
      }
    } catch {
      /* Ignore cleanup errors. */
    }
  }

  function hasStoredRefreshToken() {
    return Boolean(readRefreshToken())
  }

  function clearCachedAccessToken() {
    cachedAccessToken = ''
    cachedExpiresAt = 0
  }

  function setCachedAccessToken(token, expiresInSec) {
    const ttl = Math.max(60, Number(expiresInSec) || 3600)
    cachedAccessToken = String(token || '')
    cachedExpiresAt = Date.now() + (ttl - 60) * 1000
    return {
      accessToken: cachedAccessToken,
      expiresIn: ttl,
      expiresAt: cachedExpiresAt,
    }
  }

  async function postTokenEndpoint(formParams) {
    const body = new URLSearchParams(formParams).toString()
    const res = await doFetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    const text = await res.text().catch(() => '')
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { ok: res.ok, status: res.status, json, text }
  }

  async function signIn(options = {}) {
    try {
      const { clientId, clientSecret } = resolveDesktopCredentials(options)

      if (typeof activeAuthCancel === 'function') {
        activeAuthCancel()
        activeAuthCancel = null
      }

      const codeVerifier = generateCodeVerifier()
      const codeChallenge = generateCodeChallenge(codeVerifier)
      const state = generateState()
      const forceConsent = Boolean(options.forceConsent) || !hasStoredRefreshToken()
      const loginHint = typeof options.loginHint === 'string' ? options.loginHint.trim() : ''

      const authCodeResult = await new Promise((resolve, reject) => {
        let settled = false
        let timeoutId = null

        const server = http.createServer((req, res) => {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
          if (reqUrl.pathname === '/favicon.ico') {
            res.writeHead(204)
            res.end()
            return
          }
          if (reqUrl.pathname !== LOOPBACK_CALLBACK_PATH) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end('Not found')
            return
          }

          const returnedError = reqUrl.searchParams.get('error')
          const returnedState = reqUrl.searchParams.get('state') || ''
          const returnedCode = reqUrl.searchParams.get('code') || ''

          if (returnedError) {
            const isCancelled = returnedError === 'access_denied'
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end(
              renderCallbackHtml({
                ok: false,
                title: isCancelled ? 'Sign-in cancelled' : 'Sign-in failed',
                detail: isCancelled
                  ? 'You cancelled Google Drive sign-in. You can close this tab and return to Hongakure.'
                  : `Google returned an error (${returnedError}). You can close this tab and try again in Hongakure.`,
              }),
            )
            finish(() =>
              reject(
                createAuthError(
                  isCancelled
                    ? 'Google sign-in was cancelled.'
                    : `Google sign-in failed (${returnedError}).`,
                  isCancelled ? 'USER_CANCELLED' : returnedError,
                ),
              ),
            )
            return
          }

          if (!safeEqualStrings(returnedState, state) || !returnedCode) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end(
              renderCallbackHtml({
                ok: false,
                title: 'Invalid sign-in response',
                detail: 'The authorization state did not match. Please close this tab and retry from Hongakure.',
              }),
            )
            finish(() =>
              reject(createAuthError('Invalid OAuth callback state or missing code.', 'INVALID_STATE')),
            )
            return
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(
            renderCallbackHtml({
              ok: true,
              title: 'Connected to Google Drive!',
              detail: 'You can close this browser tab and return to Hongakure.',
            }),
          )
          finish(() => resolve({ code: returnedCode, redirectUri }))
        })

        let redirectUri = ''

        function cleanup() {
          if (timeoutId) {
            clearTimeout(timeoutId)
            timeoutId = null
          }
          if (activeAuthCancel === cancelFlow) {
            activeAuthCancel = null
          }
          try {
            server.close()
          } catch {
            /* Ignore close errors. */
          }
        }

        function finish(cb) {
          if (settled) return
          settled = true
          cleanup()
          cb()
        }

        function cancelFlow() {
          finish(() => reject(createAuthError('Superseded by a new sign-in request.', 'SUPERSEDED')))
        }

        activeAuthCancel = cancelFlow

        server.on('error', (err) => {
          finish(() =>
            reject(createAuthError(`Could not start local OAuth callback server: ${err.message}`, 'LOOPBACK_ERROR')),
          )
        })

        server.listen(0, '127.0.0.1', async () => {
          const addr = server.address()
          const port = typeof addr === 'object' && addr ? addr.port : 0
          if (!port) {
            finish(() => reject(createAuthError('Could not allocate loopback port.', 'LOOPBACK_ERROR')))
            return
          }

          redirectUri = `http://127.0.0.1:${port}${LOOPBACK_CALLBACK_PATH}`
          const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: GOOGLE_DRIVE_SCOPE,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            state,
            access_type: 'offline',
          })
          if (forceConsent) {
            params.set('prompt', 'consent')
          }
          if (loginHint) {
            params.set('login_hint', loginHint)
          }

          timeoutId = setTimeout(() => {
            finish(() =>
              reject(createAuthError('Google sign-in timed out before completing.', 'OAUTH_TIMEOUT')),
            )
          }, AUTH_TIMEOUT_MS)

          try {
            await shell.openExternal(`${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`)
          } catch (err) {
            finish(() =>
              reject(
                createAuthError(
                  `Could not open system browser for Google sign-in: ${err?.message || err}`,
                  'OPEN_BROWSER_FAILED',
                ),
              ),
            )
          }
        })
      })

      const tokenRes = await postTokenEndpoint({
        code: authCodeResult.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: authCodeResult.redirectUri,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
      })

      if (!tokenRes.ok || !tokenRes.json?.access_token) {
        const reason =
          tokenRes.json?.error_description ||
          tokenRes.json?.error ||
          `Google token exchange failed (HTTP ${tokenRes.status}).`
        throw createAuthError(reason, tokenRes.json?.error || 'TOKEN_EXCHANGE_FAILED')
      }

      const grantedScopes = String(tokenRes.json.scope || '')
        .split(/\s+/)
        .filter(Boolean)
      if (grantedScopes.length > 0 && !grantedScopes.includes(GOOGLE_DRIVE_SCOPE)) {
        throw createAuthError(
          'Please allow Hongakure to access its own Google Drive folder to sync.',
          'SCOPE_DENIED',
        )
      }

      if (tokenRes.json.refresh_token) {
        saveRefreshToken(tokenRes.json.refresh_token)
      }

      const cached = setCachedAccessToken(tokenRes.json.access_token, tokenRes.json.expires_in)
      return {
        ok: true,
        ...cached,
        hasRefreshToken: hasStoredRefreshToken(),
      }
    } catch (err) {
      return {
        ok: false,
        code: err?.code || 'ELECTRON_OAUTH_ERROR',
        message: err?.message || 'Google sign-in failed.',
      }
    }
  }

  async function refreshToken(options = {}) {
    const forceRefresh = Boolean(options.forceRefresh)
    if (!forceRefresh && cachedAccessToken && Date.now() < cachedExpiresAt) {
      return {
        ok: true,
        accessToken: cachedAccessToken,
        expiresAt: cachedExpiresAt,
        expiresIn: Math.max(60, Math.round((cachedExpiresAt - Date.now()) / 1000)),
        hasRefreshToken: hasStoredRefreshToken(),
        reused: true,
      }
    }

    if (pendingRefreshPromise) {
      return pendingRefreshPromise
    }

    pendingRefreshPromise = (async () => {
      const storedRefreshToken = readRefreshToken()
      if (!storedRefreshToken) {
        clearCachedAccessToken()
        return {
          ok: false,
          code: 'NO_REFRESH_TOKEN',
          message: 'No saved Google Drive refresh token found on this device.',
        }
      }

      const { clientId, clientSecret } = resolveDesktopCredentials(options)
      const tokenRes = await postTokenEndpoint({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: storedRefreshToken,
        grant_type: 'refresh_token',
      })

      if (!tokenRes.ok || !tokenRes.json?.access_token) {
        const errCode = tokenRes.json?.error || 'REFRESH_FAILED'
        if (errCode === 'invalid_grant' || errCode === 'unauthorized_client') {
          deleteRefreshToken()
          clearCachedAccessToken()
          return {
            ok: false,
            code: 'REFRESH_REVOKED',
            message:
              tokenRes.json?.error_description ||
              'Google Drive authorization was revoked or expired. Please sign in again.',
          }
        }
        return {
          ok: false,
          code: errCode,
          message:
            tokenRes.json?.error_description ||
            `Could not refresh Google Drive token (HTTP ${tokenRes.status}).`,
        }
      }

      if (tokenRes.json.refresh_token) {
        saveRefreshToken(tokenRes.json.refresh_token)
      }

      const cached = setCachedAccessToken(tokenRes.json.access_token, tokenRes.json.expires_in)
      return {
        ok: true,
        ...cached,
        hasRefreshToken: true,
      }
    })().finally(() => {
      pendingRefreshPromise = null
    })

    return pendingRefreshPromise
  }

  async function getStatus() {
    return {
      hasRefreshToken: hasStoredRefreshToken(),
      encryptionAvailable: isEncryptionAvailable(),
      hasValidAccessToken: Boolean(cachedAccessToken && Date.now() < cachedExpiresAt),
    }
  }

  async function signOut(options = {}) {
    const revoke = Boolean(options.revoke)
    const storedRefreshToken = readRefreshToken()
    const tokenToRevoke = storedRefreshToken || options.accessToken || cachedAccessToken

    clearCachedAccessToken()
    deleteRefreshToken()

    if (revoke && tokenToRevoke && typeof doFetch === 'function') {
      try {
        await doFetch(GOOGLE_REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: tokenToRevoke }).toString(),
        })
      } catch {
        /* Revoke is best-effort when offline. */
      }
    }

    return { ok: true }
  }

  return {
    signIn,
    refreshToken,
    getStatus,
    signOut,
  }
}

function registerGoogleAuthIpc(ipcMain, electronApis) {
  const controller = createGoogleAuthController(electronApis)

  ipcMain.removeHandler?.(GOOGLE_AUTH_IPC_CHANNELS.SIGN_IN)
  ipcMain.removeHandler?.(GOOGLE_AUTH_IPC_CHANNELS.REFRESH_TOKEN)
  ipcMain.removeHandler?.(GOOGLE_AUTH_IPC_CHANNELS.GET_STATUS)
  ipcMain.removeHandler?.(GOOGLE_AUTH_IPC_CHANNELS.SIGN_OUT)

  ipcMain.handle(GOOGLE_AUTH_IPC_CHANNELS.SIGN_IN, (_event, options) => controller.signIn(options))
  ipcMain.handle(GOOGLE_AUTH_IPC_CHANNELS.REFRESH_TOKEN, (_event, options) =>
    controller.refreshToken(options),
  )
  ipcMain.handle(GOOGLE_AUTH_IPC_CHANNELS.GET_STATUS, () => controller.getStatus())
  ipcMain.handle(GOOGLE_AUTH_IPC_CHANNELS.SIGN_OUT, (_event, options) => controller.signOut(options))

  return controller
}

module.exports = {
  GOOGLE_AUTH_IPC_CHANNELS,
  GOOGLE_DRIVE_SCOPE,
  createGoogleAuthController,
  registerGoogleAuthIpc,
}
