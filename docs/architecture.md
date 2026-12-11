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
  - Uses Node's built-in `node:sqlite` (`DatabaseSync`) with migrations v1–v8:
    - v1: `notes`, `tasks`
    - v2: `conversations`, `messages`, `memories`
    - v3: `oauth_tokens` (Spotify PKCE tokens)
    - v4: `app_settings` (runtime API keys & default provider)
    - v5: `reminded_at` + `idx_tasks_due_reminders` on `tasks` (proactive reminders)
    - v6: `channel` (`'chat'` vs `'voice'`) + `idx_conversations_channel_updated` on `conversations`
    - v7–v8: `interview_sessions` (role, difficulty, `job_description`, `resume_text`, report) and `interview_turns` (Task 6.1)
- **Interview Mode (`interview/interviewLlm.js`, `interview/interviewService.js`, `routes/interview.js`)**:
  - Uses `FREEMODEL_API_KEY2` exclusively (`config.freemodelApiKey2`) via `/api/interview/*` to generate JD/resume-tailored questions, evaluate answers (`1–10`), issue adaptive 1-step follow-ups, parse PDF/TXT resumes (`/api/interview/parse-resume`), and produce final reports (`resumeScore`, `interviewPerformance`, `knowledge`, `speakingSkills`, `acceptanceProbability`, `insights`).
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

- Built with **React 19**, **Vite 6**, **Tailwind CSS v4**, **Framer Motion**, **Lucide icons**, and **GSAP** in a black & crimson/ruby theme (`#080708` / `#C03040` / `#D04050`) matching Quixi's custom logo (`frontend/public/logo.png`).
- **Navigation & Views**:
  - **`FloatingNavPill.jsx`**: Bottom-centered GSAP-animated segmented pill (`Interview`, `Reminders`, `Chat`, `Talk`, `Memory`, `Settings`), defaulting to **`Talk`**, synced via `ResizeObserver` and `document.fonts.ready`.
  - **`InterviewView.jsx`**: Dedicated interview practice mode with JD/resume inputs (paste or PDF/TXT upload), difficulty selection, hands-free turn-by-turn voice loop, session history, and final performance report.
  - **`TalkView.jsx` + `AsciiOrb.jsx`**: Text-free voice screen with `7px` crimson `<canvas>` `AsciiOrb` (`idle`, `listening`, `thinking`, `speaking`), circular mic-only button, and floating **Voice History** modal (`channel = 'voice'`) triggered from `ChatHeader`.
  - **Chat**: Text-only chat (no TTS playback) with Spacebar/mic voice-to-text into the input box (or auto-send via `autoSendChatVoice`), **New Chat**, and floating **Chat History** modal (`channel = 'chat'`) in `ChatHeader`.
  - **`RemindersView.jsx`**: Inline task & reminder manager (`Pending`, `Completed`, `All`) paired with the `30s` desktop reminder poller.
  - **`MemoryDrawer.jsx` & `SettingsDrawer.jsx`**: Render inline from the floating nav pill.
- `frontend/vite.config.js` sets `base: './'` so `frontend/dist/index.html` loads over `file://` in packaged Electron builds.
- `frontend/src/services/api.js` automatically targets `http://localhost:3001` under `file://` and `/api` during Vite dev (`http://localhost:5173`).


---

## 4. Resource Usage by Stage

Measured on Windows (CPU `int8` mode):
- **Node.js backend (`backend/src/server.js`)**: **`138.3 MB`** RSS (Express + SQLite + 24-tool registry + LLM gateway).
- **Python voice worker (`voice/voice_worker.py`)**:
  - Imports loaded (before first STT): **`50.4 MB`** RAM
  - After first wake-word check (`tiny.en` `int8` loaded): **`142.9 MB`** RAM (`+92.5 MB`)
  - After first voice command (`base.en` `int8` loaded): **`264.3 MB`** RAM (`+121.4 MB`)
- **In-memory TTS cache (`ttsCache`)**: **`~11 KB`** (`11,232` bytes) at startup (`"Yes Boss?"`), **`< 1 MB`** typical, capped at **`~2–6 MB`** max (`80` entries × `≤220` chars), **`0 bytes`** disk.

| Stage | CPU | Measured RAM / Storage | Network |
| --- | --- | --- | --- |
| **1. Idle Background (Tray + Overlay)** | **~0%** (`100ms` JS mic RMS polling only; Whisper & LLM idle) | Node backend **`138.3 MB`** + Electron tray/overlay (`mainWindow` not created) + TTS cache **`~11 KB`** (`50.4 MB` Python if prewarmed) | **0** (after 1-time startup prewarm) |
| **2. Wake-Word Check (`tiny.en`)** | Brief CPU burst on sustained speech (`200ms+` above `RMS 0.018`) | Python worker **`142.9 MB`** (`tiny.en` `int8` warm in RAM); temp WAV deleted | **0** (100% local) |
| **3. Command Capture & STT (`base.en`)** | Brief CPU burst for `ffmpeg-static` + `base.en` (`int8`, `1s` silence cutoff) | Python worker **`264.3 MB`** (`tiny.en` + `base.en` `int8` warm in RAM); temp files deleted | **0** (100% local) |
| **4. LLM & Tool Execution** | Minimal (JSON routing + SQLite WAL; PowerShell/COM only on volume/media) | Node **`138.3 MB`**; `0–5` filtered tool schemas (`≤6` history messages / `≤3000` chars) | 1–2 HTTPS calls (**Groq** > **FreeModel** > **Gemini**) |
| **5. Voice Reply (TTS)** | **~0%** (`edge-tts` streams chunks; **0%** on cache hits) | In-memory LRU `ttsCache`: **`~11 KB`** startup, **`< 1 MB`** typical, **`~2–6 MB`** max, **`0 bytes`** disk | **0** on cache hit (`X-TTS-Cache: HIT`); 1 `edge-tts` stream on miss |
| **6. Main Window Open (`Show Quixi`)** | Low (React + GSAP while visible) | Creates `mainWindow` renderer; destroyed when closed to return to tray footprint | Local `127.0.0.1:3001` API calls only |

### How We Reduced Resource Usage to These Levels

1. **Overlay-First Electron Lifecycle (`desktop/main.js`)**: In background mode, only the system tray and tiny hidden `overlay.html` stay alive; the heavy React + GSAP `mainWindow` is created lazily on **Show Quixi** and destroyed when closed.
2. **Zero-Whisper Silence & Music Gate (`desktop/overlay.html`)**: Background listening uses lightweight `100ms` Web Audio RMS polling + `200ms` sustained speech gating (`SPEECH_RMS_THRESHOLD = 0.018`) + `echoCancellation` / `noiseSuppression`, so Whisper uses **0% CPU** during silence and ignores speaker music.
3. **Quantized Persistent `int8` Whisper Worker (`voice/voice_worker.py`)**: Models run on CPU in `int8` (`tiny.en` `+92.5 MB`, `base.en` `+121.4 MB`) with `no_speech_prob > 0.6` filtering, kept warm in one persistent process instead of spawning Python per command or allocating GPU VRAM.
4. **Dynamic Tool Filtering & Fast-Path Replies (`backend/src/assistant/agentRunner.js`)**: `selectToolsForMessages()` attaches only `0–5` relevant tools per turn instead of all `24` (`14,674` chars), `tryBuildFastToolReply()` skips the 2nd LLM call for deterministic actions, and history is capped at `6` messages / `3000` chars.
5. **Diskless Streaming TTS & Bounded LRU Cache (`backend/src/voice/ttsService.js`)**: `tts_edge_stream` streams MP3 chunks directly without writing `.txt`/`.mp3` files to disk, and the RAM cache is bounded to `80` short phrases (`≤220` chars) and cleared only when the voice changes.
