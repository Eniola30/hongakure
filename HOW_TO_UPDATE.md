# How to Set Up & Update Hongakure (Windows `.exe` + Android `.apk`)

You only have to do **Section 1** and **Section 2** **once**. After that, whenever you want to ship a new version to both your Windows PC and your Android phone automatically, just paste the 1-line prompt in **Section 3**!

---

## 1. One-Time GitHub Repository Secrets Setup

Open your private GitHub repository **`Eniola30/hongakure`** in your browser:
1. Click **Settings** (top tab).
2. In the left sidebar, click **Secrets and variables** → **Actions**.
3. Click **New repository secret** and add each of the **9 secrets** below (exact spelling, case-sensitive):

| Secret Name | What to Paste |
| --- | --- |
| `VITE_GOOGLE_WEB_CLIENT_ID` | Your Google Cloud OAuth **Web application** Client ID (used by Web & Android Google Drive Sync). |
| `VITE_GOOGLE_DESKTOP_CLIENT_ID` | Your Google Cloud OAuth **Desktop app** Client ID (used by Windows Electron Google Drive Sync). |
| `VITE_GOOGLE_DESKTOP_CLIENT_SECRET` | Your Google Cloud OAuth **Desktop app** Client Secret (from the same Desktop app OAuth client). |
| `VITE_GH_READ_TOKEN` | A **Fine-grained Personal Access Token** from GitHub (Settings → Developer settings → Personal access tokens → Fine-grained tokens) scoped **only** to `Eniola30/hongakure` with **Repository permissions → Contents: Read-only** (used by Android OTA updates). |
| `GH_UPDATE_TOKEN` | Paste the **same read-only GitHub token** as `VITE_GH_READ_TOKEN` (used by the Windows desktop auto-updater). |
| `ANDROID_KEYSTORE_BASE64` | The Base64 text of your `C:\Users\folay\hongakure-release.jks` file (copy it in 1 click using the PowerShell command in Section 2 below). |
| `ANDROID_KEYSTORE_PASSWORD` | The keystore password you created for `hongakure-release.jks`. |
| `ANDROID_KEY_ALIAS` | The key alias inside `hongakure-release.jks`. |
| `ANDROID_KEY_PASSWORD` | The key password for that alias inside `hongakure-release.jks`. |

> **Safety reminder:** Never share your `.env` file or `hongakure-release.jks` file, and never commit them to Git (`.gitignore` already blocks them automatically).

---

## 2. One-Line Windows PowerShell Command for `ANDROID_KEYSTORE_BASE64`

Open **Windows PowerShell**, paste this single line, and press **Enter** — it copies the entire Base64 text of `C:\Users\folay\hongakure-release.jks` straight to your clipboard so you can paste it directly into the `ANDROID_KEYSTORE_BASE64` GitHub secret:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\Users\folay\hongakure-release.jks")) | Set-Clipboard
```

*(Nothing prints in PowerShell when it succeeds — the Base64 text is already in your clipboard, ready for `Ctrl+V`!)*

---

## 3. One-Line Prompt to Publish Any New Update

Whenever you want to release a new version of Hongakure to both **Windows** and **Android**, paste this exact 1-line prompt into Antigravity:

> **Bump Hongakure's version in `package.json`, run `npm run build` to verify zero errors, commit all changes, create and push a matching `vX.Y.Z` Git tag to `Eniola30/hongakure`, and tell me the release version.**

### What happens automatically after you push the tag:
1. GitHub Actions automatically builds **both** apps in parallel for free:
   - **Windows**: `Hongakure-Setup-X.Y.Z.exe` + `latest.yml`
   - **Android**: signed `Hongakure-X.Y.Z.apk` + `dist.zip` + `update-manifest.json`
2. **First-time install**: Download `Hongakure-Setup-X.Y.Z.exe` (Windows) and `Hongakure-X.Y.Z.apk` (Android) once from your GitHub **Releases** page.
3. **Every future update**:
   - **Windows app** downloads the update automatically in the background and shows a pink banner: `Update vX.Y.Z ready — Restart to install`.
   - **Android app** downloads the web update (`dist.zip`) automatically in the background and shows a pink banner: `Update ready — Tap to reload` (no need to reinstall the `.apk` unless native Android plugins change!).

*(Tip: You can also trigger a build manually anytime from GitHub → **Actions** → **Build & Release Hongakure** → **Run workflow**.)*
