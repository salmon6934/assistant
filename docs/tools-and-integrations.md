# Tools & Integrations

Quixi executes actions through a schema-validated **Tool Registry** (`backend/src/tools/registry.js`) with no arbitrary shell command execution by the LLM.

---

## 1. Application Launcher (`open_application`)

- **Allowlist (`backend/src/tools/apps/apps.json`)**:
  - Explicit JSON allowlist (with `backend/src/tools/apps/apps.example.json` as the tracked template; `apps.json` is gitignored).
  - Supports three launch types:
    - **`aumid`**: Store / Start Menu apps via `explorer.exe shell:AppsFolder\<AppID>` (WhatsApp, Spotify, Discord, Brave, etc.).
    - **`exe`**: Standalone Windows executables via hidden PowerShell `Start-Process ... -WindowStyle Normal` (ensures visible windows even when the backend starts hidden).
    - **`uri`**: Protocol URIs such as Steam games (`steam://rungameid/<id>`) via `explorer.exe`.
  - Built-in system tools: `task_manager`, `file_explorer`, `settings`.
  - Supports custom voice aliases (including speech-to-text variants like `"this card"` → Discord).
- **Managing Allowed Apps**: Open **Settings → Apps** to search installed Windows/Start Menu apps & Steam games (`GET /api/apps/installed`), browse for `.exe` files, add voice aliases, or remove entries.

---

## 2. Spotify, YouTube & Media Controls (`backend/src/tools/media/`)

- **`play_youtube_video`**: Searches YouTube for the query, extracts the top `videoId`, and opens `https://www.youtube.com/watch?v=<id>` directly in Brave Browser (with search-URL fallback).
- **`play_spotify_song`**, **`list_spotify_playlists`**, **`play_spotify_playlist`**:
  - Uses **Spotify Web API with OAuth PKCE** (`backend/src/tools/media/spotifyService.js`, `backend/src/routes/spotify.js`) — no `SPOTIFY_CLIENT_SECRET` required.
  - Tokens are stored in SQLite (`oauth_tokens`) and refreshed automatically.
  - Wakes your Windows Spotify desktop device and auto-plays tracks/playlists (Spotify Premium required for remote playback API; Free accounts automatically fall back to opening the exact `spotify:track:` / `spotify:playlist:` URI).
- **`media_control`**:
  - Playback keys (`play_pause`, `next`, `previous`, `stop`) via Windows `keybd_event`.
  - **1–10 Master Volume & Mute** (`set_volume`, `volume_up`, `volume_down`, `mute`, `unmute`) via Windows Core Audio (`IAudioEndpointVolume`).

---

## 3. Productivity, Web, Files & Memory

- **Web & Browser**: `open_website` (validated `http:`/`https:` in Brave), `search_bookmarks` (Brave bookmarks), `search_web`, and Playwright browser tools (`browser_navigate`, `browser_get_title`, `browser_extract_text`, `browser_submit_form` with confirmation).
- **Files & Documents**: `search_files` (approved directories only, size/extension filters) and `summarize_document` (local PDF/text chunking).
- **Notes, Tasks & Reminders**: `create_note`, `get_notes`, `create_task`, `list_tasks`, `complete_task` (backed by SQLite). Tasks with a `dueAt` timestamp are checked every `30s` (`POST /api/tasks/reminders/poll` from `desktop/main.js`) and fire a one-time Windows toast notification + spoken TTS reminder (`< 1 MB` RAM, `~0.01%` idle CPU).
- **Personal Memory**: `save_memory`, `recall_memories`, `delete_memory`, plus a **Memory** drawer in the UI to inspect, edit, or delete saved facts.
