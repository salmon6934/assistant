# Quixi — Personal Desktop AI Assistant

**Quixi** is a hands-free personal AI assistant for **Windows 10/11** that lives in your system tray and helps you control your PC, stay organized, search your files and the web, and practice mock interviews—by voice or text.

Say **"Hey Quixi"** / **"OK Quixi"** / **"Hi Quixi"** (or press **`Ctrl+Shift+Space`**) from anywhere on Windows to summon the floating crimson **ASCII Orb**, speak your request, and hear Quixi reply aloud using **Kokoro** (local neural voice) or **`edge-tts`**.

---

## What Quixi Does

- **Hands-Free Voice & Floating Overlay:** Lives in your system tray, wakes on **"Hey Quixi"** / **"OK Quixi"** / **"Hi Quixi"** or **`Ctrl+Shift+Space`**, and shows a floating crimson **ASCII Orb** with live spoken captions.
- **Control Your PC & Apps:** Open approved desktop apps and games (*"Hey Quixi, open Discord"*), adjust master volume (`1–10`), mute/unmute, and control media playback (`play/pause`, `next`, `previous`).
- **Play Music & Videos:** Play songs or personal playlists on **Spotify** (OAuth PKCE), or search and open **YouTube** videos in Brave.
- **Reminders, Notes & Personal Memory:** Set due-time reminders (with background Windows toast + spoken alerts), save notes/tasks, and store persistent personal memories (e.g., preferences or folder locations).
- **Web, Bookmarks & Local Files:** Search the live web, open Brave bookmarks, and search/summarize local documents (PDFs, text, markdown) in approved folders.
- **Mock Interview Mode:** Say *"enter interview mode"* or open the **Interview** tab, paste a job description and your resume (or upload PDF/TXT), pick a difficulty level, and run a hands-free turn-by-turn voice interview with adaptive follow-ups and a final report (Resume Score, Performance, Knowledge, Speaking Skills, Acceptance Probability, and 3–5 insights).

---

## App Sections & Architecture

- **Floating Pill Navigation (`Interview` · `Reminders` · `Chat` · `Talk` · `Memory` · `Settings`):**
  - **Talk** *(default)*: Voice-first screen with the animated ASCII Orb, mic button, and separate floating **Voice History**.
  - **Chat**: Text-only conversations with Spacebar/mic voice-to-text, **New Chat**, and floating **Chat History**.
  - **Interview / Reminders / Memory / Settings**: Dedicated inline views for mock interviews, task reminders, saved memories (with categories), app allowlist management, voices, themes, and API keys.
- **Local Voice Engine:** Local `faster-whisper` speech-to-text (`tiny.en` wake word + `base.en` commands) and **Kokoro** local neural TTS (with **`edge-tts`** and Windows Speech fallbacks).
- **Multi-Provider LLM Failover:** Automatic failover across **Groq**, **FreeModel**, and **Gemini** with intent-based tool selection.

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

Quixi uses **your own API keys** (stored locally on your machine—no keys are bundled). You can add **1, 2, or all 3** LLM keys; any unconfigured provider is skipped automatically, and failover rotates only among the keys you provide.

Configure them **directly inside the app** (no `.env` editing required) or via `backend/.env` when running from source:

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
*(For **Interview Mode**, `FREEMODEL_API_KEY2` can be a separate key or your same default `FREEMODEL_API_KEY`.)*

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
- [**Building & Releases**](./docs/building-and-releases.md) — Packaging `Quixi Setup 0.1.0.exe` with `electron-builder` for GitHub Releases
