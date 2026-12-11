# Quixi — Personal Desktop AI Assistant

**Quixi** is a voice-enabled, background-capable personal AI assistant for **Windows 10/11** built with **Electron**, **React + Vite**, **Node.js + Express**, and **SQLite**.

It lives quietly in your system tray, wakes on **"Hey Quixi"** / **"OK Quixi"** / **"Hi Quixi"** or **`Ctrl+Shift+Space`**, shows a floating crimson **ASCII Orb** with chunked spoken captions, and speaks back using **Kokoro** (100% local neural TTS) or **`edge-tts`** (with automatic Windows Speech fallback).

---

## Key Features

- **Background Tray Assistant & Floating ASCII Orb**: Starts in the system tray, wakes hands-free (`"Hey Quixi"`) or via `Ctrl+Shift+Space`, and displays a floating top-of-screen ASCII Orb with live chunked captions synced to speech.
- **Floating Pill UI (`Interview` · `Reminders` · `Chat` · `Talk` · `Memory` · `Settings`)**:
  - **Interview**: Practice interviews powered by `FREEMODEL_API_KEY2`, tailored to your **Job Description** and **Resume** (paste or PDF/TXT upload) with a hands-free turn-by-turn voice loop, adaptive follow-ups, session history, and a final report (**Resume Score**, **Performance**, **Knowledge**, **Speaking Skills**, **Acceptance Probability %**, and **3–5 Key Insights**). Say *"enter interview mode"* to open it by voice.
  - **Talk** *(default)*: Text-free voice screen with the `7px` ASCII Orb, circular mic button, and separate floating **Voice History**.
  - **Chat**: Text-only conversations with Spacebar/mic voice-to-text (optional auto-send in Settings), **New Chat**, and floating **Chat History**.
  - **Reminders**: Create, view, and complete tasks with due times—checked every `30s` in the background with native Windows toast notifications and spoken alerts.
- **Multi-Provider LLM Gateway**: **`groq` > `freemodel` > `gemini`** automatic failover (including mid-turn tool-call failover), intent-based tool filtering (`0–5` tools per turn), and fast-path action confirmations.
- **Local Voice STT & Neural TTS**:
  - Local `faster-whisper` (`tiny.en` wake word + `base.en` commands) with bundled `ffmpeg-static`, echo cancellation, and confidence filtering.
  - **Kokoro (`kokoro-onnx` `int8`)** local neural voices (10-minute keep-warm / idle-sleep lifecycle + 8 instant preview WAVs) and streaming **`edge-tts`**, with voice-scoped RAM caching (`0ms` greeting hits) and auto-listen on follow-up questions.
- **Controlled App Launcher**: Explicit `apps.json` allowlist managed through **Settings → Apps** (Start Menu & Steam scanner + `.exe` picker + voice aliases).
- **Spotify, YouTube & Volume Control**:
  - Auto-play songs and personal playlists on Spotify via **OAuth PKCE** (no client secret needed).
  - Open top matching YouTube videos directly in Brave Browser.
  - System-wide playback controls (`play_pause`, `next`, `previous`) and **1–10 master volume** + deterministic **mute/unmute**.
- **Web, Files & Personal Memory**: Live web search, Brave bookmarks, headless Playwright browser tools, local file search & PDF/text summarization, and SQLite-backed personal memory.
- **Personalization & Privacy**: Custom user name (defaults to `"Boss"`), Dark (black & crimson) / Light / System themes, and **Privacy Mode** (mutes mic via voice *"turn on privacy mode"*, header, or tray).

---

## Installation

### Option 1: Windows Installer (GitHub Releases — Recommended)
1. Download **`Quixi Setup 0.1.0.exe`** (or latest release installer) from the [**Releases**](../../releases) page and run it.
2. Launch **Quixi** from the Start Menu (or pin it to your Taskbar).
3. **Add API Keys**: Open **Settings** (in the bottom pill) → **General** → **API Keys & AI Provider** and save your Groq / FreeModel / Gemini key (see below).
4. **Enable Voice Engine** *(1-click, requires [Python 3.11+](https://www.python.org/downloads/) with "Add python.exe to PATH" checked)*:
   - Open **Settings → Voice** and click **Setup Voice Engine** to install Whisper STT, Edge TTS, and Kokoro TTS automatically, then relaunch Quixi.

### Option 2: Run from Source
**Prerequisites:** Windows 10/11, Node.js (v20+), Python 3.11+

```powershell
git clone https://github.com/salmon6934/quixi.git
cd quixi

# 1. Install dependencies & build frontend
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run build
npm.cmd --prefix desktop install

# 2. Set up local Python environment for Whisper STT, Edge TTS & Kokoro TTS
python -m venv voice\.venv
voice\.venv\Scripts\pip install faster-whisper edge-tts kokoro-onnx

# 3. Launch Quixi (or pass --background to start in system tray)
npm.cmd --prefix desktop start
```

---

## Setting Up API Keys

You can configure keys **directly inside the app** (no `.env` editing required) or via `backend/.env` when running from source:

### In the App (Recommended for Installer & Source)
1. Open **Quixi** → **Settings** (bottom pill) → **General** → **API Keys & AI Provider**.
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
FREEMODEL_API_KEY2=your_interview_freemodel_key
GEMINI_API_KEY=your_gemini_key
DEFAULT_LLM_PROVIDER=groq
SPOTIFY_CLIENT_ID=your_spotify_client_id
```

---

## Privacy & Data Boundaries

- **Local by default:** Speech-to-text (`faster-whisper`), local neural TTS (`Kokoro`), SQLite history/memories/tasks/interviews, and file search run locally on your machine.
- **What leaves your machine:** When you send a chat/voice prompt, run an interview turn, or use `edge-tts` / `search_web`, only the relevant prompt/context (or TTS/search query) is sent to your configured cloud provider (`Groq`, `FreeModel`, `Gemini`, Microsoft Edge TTS, or DuckDuckGo).
- **Controls:** File tools are restricted to approved directories (`Documents`, `Downloads`, `Desktop`, and configured folders) and skip `.env`/`.ssh`/keys; destructive actions (`delete_memory`, `browser_submit_form`) require confirmation; **Privacy Mode** immediately stops mic and wake-word capture.

---

## Documentation

Detailed documentation is available in the [`docs/`](./docs/) folder:

- [**Architecture**](./docs/architecture.md) — Electron overlay-first shell, Express backend, SQLite migrations, and LLM failover
- [**Voice & Wake Word**](./docs/voice-and-wake-word.md) — `"Hey Quixi"` pipeline, Whisper STT, `edge-tts`, and global shortcuts
- [**Tools & Integrations**](./docs/tools-and-integrations.md) — App allowlist, Spotify PKCE, YouTube, 1–10 volume control, web, files, and memory
- [**Settings & Personalization**](./docs/settings-and-personalization.md) — Themes, voices, API keys UI, and Privacy Mode
- [**Building & Releases**](./docs/building-and-releases.md) — Packaging `Quixi Setup.exe` with `electron-builder` for GitHub Releases
- [**Project Scope**](./docs/scope.md) — Original MVP scope and design goals
