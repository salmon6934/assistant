# Quixi — Personal Desktop AI Assistant

**Quixi** is a voice-enabled, background-capable personal AI assistant for **Windows 10/11** built with **Electron**, **React + Vite**, **Node.js + Express**, and **SQLite**.

It lives quietly in your system tray, wakes on **"Hey Quixi"** / **"OK Quixi"** or **`Ctrl+Shift+Space`**, shows a sleek animated top-of-screen listening pill, and speaks back with natural neural voices (**`edge-tts`** with automatic offline Windows Speech fallback).

---

## Key Features

- **Background Tray Assistant & Floating Pill**: Starts in the system tray, wakes on **"Hey Quixi"** / **"OK Quixi"** or `Ctrl+Shift+Space`, and auto-hides the top pill when finished.
- **Multi-Provider LLM Gateway**: Primary **Groq** with automatic failover (**`groq` > `freemodel` > `gemini`**), dynamic intent-based tool filtering, fast-path action confirmations, and cooldown handling.
- **Local Voice STT + Streaming Neural TTS**: Local `faster-whisper` (`tiny.en` for wake word, `base.en` for commands) with bundled `ffmpeg-static`, plus streaming `edge-tts` neural voices (`en-US-AvaMultilingualNeural`), voice-scoped in-memory TTS cache/prewarm, auto-listen on follow-up questions, and offline Windows Speech fallback.
- **Controlled App Launcher**: Explicit `apps.json` allowlist managed through **Settings → Apps** (Start Menu & Steam scanner + `.exe` picker + voice aliases).
- **Spotify, YouTube & Volume Control**:
  - Auto-play songs and personal playlists on Spotify via **OAuth PKCE** (no client secret needed).
  - Open top matching YouTube videos directly in Brave Browser.
  - System-wide playback controls (`play_pause`, `next`, `previous`) and **1–10 master volume** + deterministic **mute/unmute**.
- **Personalization & Privacy**: Custom user name (defaults to `"Boss"`), Light/Dark/System themes, voice preview, Privacy Mode (mutes mic hardware), and SQLite-backed conversation history & personal memory.

---

## Installation

### Option 1: Windows Installer (GitHub Releases — Recommended)
1. Download **`Quixi Setup.exe`** from the [**Releases**](../../releases) page.
2. Run the installer and launch **Quixi** from the Start Menu (or pin it to your Taskbar).
3. Open **Settings** (gear icon) → **General** → **API Keys & AI Provider** to add your API keys (see below).

### Option 2: Run from Source
**Prerequisites:** Windows 10/11, Node.js (v20+), Python 3.11+

```powershell
git clone https://github.com/salmon6934/assistant.git
cd assistant

# 1. Install dependencies & build frontend
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run build
npm.cmd --prefix desktop install

# 2. Set up local Python environment for Whisper STT & edge-tts
python -m venv voice\.venv
voice\.venv\Scripts\pip install faster-whisper edge-tts

# 3. Launch Quixi (or use `run background` to start in system tray)
npm.cmd --prefix desktop start
```

---

## Setting Up API Keys

You can configure keys **directly inside the app** (no `.env` editing required) or via `backend/.env` when running from source:

### In the App (Recommended for Installer & Source)
1. Open **Quixi** → click the **Settings** (gear) icon → **General** → **API Keys & AI Provider**.
2. Add at least one LLM key:
   - **Groq API Key**: Get a free key at [console.groq.com](https://console.groq.com) (`gsk_...`).
   - **FreeModel API Key**: Get a key at [freemodel.in](https://freemodel.in) (`fm_...`).
   - **Gemini API Key**: Get a key at [aistudio.google.com](https://aistudio.google.com).
3. *(Optional)* **Spotify Client ID (PKCE)**:
   - Create an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) with Redirect URI `http://127.0.0.1:3001/api/spotify/callback`.
   - Paste only the **Client ID** (no Client Secret needed), click **Save Keys**, then go to **Settings → Apps → Connect Spotify**.

### Via `backend/.env` (Source Development)
Copy `.env.example` to `backend/.env` and fill in:
```env
GROQ_API_KEY=your_groq_key
FREEMODEL_API_KEY=your_freemodel_key
GEMINI_API_KEY=your_gemini_key
DEFAULT_LLM_PROVIDER=groq
SPOTIFY_CLIENT_ID=your_spotify_client_id
```

---

## Documentation

Detailed documentation is available in the [`docs/`](./docs/) folder:

- [**Architecture**](./docs/architecture.md) — Electron overlay-first shell, Express backend, SQLite migrations, and LLM failover
- [**Voice & Wake Word**](./docs/voice-and-wake-word.md) — `"Hey Quixi"` pipeline, Whisper STT, `edge-tts`, and global shortcuts
- [**Tools & Integrations**](./docs/tools-and-integrations.md) — App allowlist, Spotify PKCE, YouTube, 1–10 volume control, web, files, and memory
- [**Settings & Personalization**](./docs/settings-and-personalization.md) — Themes, voices, API keys UI, and Privacy Mode
- [**Building & Releases**](./docs/building-and-releases.md) — Packaging `Quixi Setup.exe` with `electron-builder` for GitHub Releases
- [**Project Scope**](./docs/scope.md) — Original MVP scope and design goals
