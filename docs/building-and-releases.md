# Building & Releasing Quixi (`Quixi Setup.exe`)

This guide covers running Quixi from source and packaging the Windows NSIS installer with `electron-builder` for GitHub Releases.

---

## 1. Running from Source (Development)

### Prerequisites
- **Windows 10 / 11** (64-bit)
- **Node.js** (v20+ recommended; tested on v24/v26)
- **Python 3.11+** (for local Whisper STT and `edge-tts`)

### Setup
```powershell
# 1. Install Node dependencies
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
npm.cmd --prefix desktop install

# 2. Build the React frontend
npm.cmd --prefix frontend run build

# 3. Create Python venv for STT, Edge TTS & Kokoro TTS
python -m venv voice\.venv
voice\.venv\Scripts\pip install faster-whisper edge-tts kokoro-onnx

# 4. (Optional) Copy environment template
copy .env.example backend\.env
```

### Launch
```powershell
# Normal window
npm.cmd --prefix desktop start

# Start minimized in system tray (background mode)
npm.cmd --prefix desktop run background

# Automated desktop smoke test
npm.cmd --prefix desktop run smoke
```

---

## 2. Building the Windows Installer (`Quixi Setup.exe`)

`desktop/package.json` is configured with `electron-builder`:
- **Target**: Windows `nsis` (`x64`), outputting to `desktop/release/`.
- **Bundled resources**: `frontend/dist`, `backend` (excluding `.env` and `apps.json`), `voice/*.py`, `voice/*.ps1`, `voice/models/kokoro/**/*` (Kokoro `int8` model + 8 preview WAVs), and `ffmpeg-static`.
- **Voice Engine for Installer Users**: `voice/.venv` is intentionally excluded (standard venvs hardcode machine paths). End users with Python 3.11+ click **Setup Voice Engine** in **Settings → Voice** (`POST /api/voice/setup`) to install `faster-whisper`, `edge-tts`, and `kokoro-onnx` into `userData/voice/.venv`.
- **Packaged data paths**: In packaged mode (`app.isPackaged === true`), `desktop/main.js` stores `assistant.db`, `apps.json`, and `quixi-settings.json` in `%APPDATA%\aiassistant-desktop\`.

### Build Steps
```powershell
# 1. Build the latest frontend bundle
npm.cmd --prefix frontend run build

# 2. Run smoke test (optional)
npm.cmd --prefix desktop run smoke

# 3. Build the Windows installer
npm.cmd --prefix desktop run dist
```

The installer (`Quixi Setup <version>.exe`) will be generated inside `desktop/release/`.

---

## 3. Publishing on GitHub Releases

1. Tag a release (e.g., `v0.1.0`) and push to GitHub.
2. Create a new **GitHub Release** for that tag.
3. Upload `Quixi Setup <version>.exe` (and `latest.yml` if using auto-update) from `desktop/release/`.
4. End users simply download `Quixi Setup.exe`, run the installer, and enter their API keys in **Settings → General → API Keys & AI Provider**.

> [!NOTE]
> Local voice transcription (`faster-whisper`) requires Python + `faster-whisper` in `voice/.venv` if not bundled separately. Without `voice/.venv`, text chat, app launching, media controls, and Windows Speech TTS still work; `edge-tts` also uses `voice/.venv` and falls back to Windows Speech automatically.
