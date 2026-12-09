# Quixi Architecture

Quixi is split into three cooperating layers: an **Electron desktop shell**, a **Node.js + Express backend**, and a **React + Vite UI**.

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Electron Main Process (desktop/main.js)                              │
│ - System Tray, Global Shortcut (Ctrl+Shift+Space), Login Auto-Start  │
│ - Overlay Window (desktop/overlay.html): always-alive wake/voice pill│
│ - Main Window (React UI): lazy-created on "Show Quixi", closed on X  │
│ - Context-isolated Preload Bridge (desktop/preload.cjs)              │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTP (127.0.0.1:3001 / localhost:3001)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Express Backend (backend/src/server.js)                              │
│ - Assistant Runner & Context Manager (SQLite conversations/memory)   │
│ - LLM Gateway (Groq primary + Gemini failover + cooldown tracking)   │
│ - Tool Registry (allowlisted apps, Spotify/YouTube/media, web, files)│
│ - Voice Pipeline (faster-whisper STT + ffmpeg-static + edge-tts/SAPI)│
└──────────────────────────────────────────────────────────────────────┘
```

---

## 1. Desktop Shell (`desktop/`)

- **`desktop/main.js`**:
  - Enforces a single-instance lock (`app.requestSingleInstanceLock()`).
  - Auto-starts `backend/src/server.js` using Electron's bundled Node (`ELECTRON_RUN_AS_NODE=1`) if port `3001` is not already listening, and stops it cleanly on quit.
  - Uses an **overlay-first** design: in `--background` mode, only `tray` and the hidden `overlayWindow` (`desktop/overlay.html`) stay active in memory; `mainWindow` (the full React + GSAP UI) is created lazily when clicking **Show Quixi** and destroyed when closed.
  - Resolves `process.resourcesPath` when packaged via `electron-builder` and stores `assistant.db` and `apps.json` in `app.getPath('userData')`.
- **`desktop/preload.cjs`**:
  - Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
  - Exposes `window.assistantDesktop` via `contextBridge` with strictly allowlisted IPC channels.
- **`desktop/settingsStore.js`**:
  - Persists user preferences (`userName`, `theme`, `greetingEnabled`, `launchAtLogin`, `voiceName`, `speechRate`, `speechPitch`, `speechVolume`, `wakeWordEnabled`, `privacyMode`, `globalShortcut`) in `userData/quixi-settings.json`.

---

## 2. Backend (`backend/src/`)

- **Database (`database/db.js`, `database/migrations.js`)**:
  - Uses Node's built-in `node:sqlite` (`DatabaseSync`) with migrations v1–v4:
    - v1: `notes`, `tasks`
    - v2: `conversations`, `messages`, `memories`
    - v3: `oauth_tokens` (Spotify PKCE tokens)
    - v4: `app_settings` (runtime API keys & default provider)
- **LLM Gateway (`llm/gateway.js`, `llm/failover.js`, `llm/providers/`)**:
  - Supports **Groq** (`openai/gpt-oss-120b`), **FreeModel** (`deepseek-v4.1-flash-1017` via `https://freemodel.in/v1`), and **Google Gemini** (`gemini-3.5-flash-lite`) in default failover order **`groq` > `freemodel` > `gemini`**, with normalized tool-calling, retries, cooldowns, and automatic mid-turn failover.
  - `gemini.js` normalizes `ARRAY` schemas (`items` fallback) and serializes cross-provider tool calls (without `thoughtSignature`) as text context so mid-turn failover succeeds.
- **Assistant Runner (`assistant/agentRunner.js`, `assistant/conversationManager.js`)**:
  - **Dynamic tool filtering (`selectToolsForMessages`)**: Attaches only intent-matched tool schemas per turn (`0` tools for pure Q&A) instead of all 24 definitions (`14,674` chars).
  - **Fast-path action replies (`tryBuildFastToolReply`)**: Skips the second LLM round-trip for single-step deterministic actions (`open_application`, `open_website`, `media_control`, `play_youtube_video`, `play_spotify_song`, `play_spotify_playlist`).
  - **Context trimming**: Defaults to `MAX_CONVERSATION_MESSAGES=6` and `MAX_CONTEXT_CHARS=3000`.
  - **Follow-up detection (`extractResponseStatus`)**: Parses and strips `[[STATUS:FOLLOWUP]]` / `[[STATUS:ANSWERED]]` tags so clients know when to auto-listen for a reply.

---

## 3. Frontend (`frontend/src/`)

- Built with **React 19**, **Vite 6**, **Tailwind CSS v4**, **Lucide icons**, and **GSAP**.
- `frontend/vite.config.js` sets `base: './'` so `frontend/dist/index.html` loads over `file://` in packaged Electron builds.
- `frontend/src/services/api.js` automatically targets `http://localhost:3001` under `file://` and `/api` during Vite dev (`http://localhost:5173`).
