# Settings & Personalization

Open **Settings** from the floating navigation pill (or manage background toggles from the system tray menu). Changes take effect immediately and persist across restarts.

---

## 1. General

- **What would you like to be called?**: Defaults to **`Boss`**. Quixi uses this name at the end of replies, in startup/quit greetings, and wake-word prompts (`"Yes Boss?"`).
- **Theme**: **Light**, **Dark** (black & crimson/ruby red), or **System** (follows Windows color scheme automatically).
- **Startup & quit greetings**: Toggle randomized voice greetings on launch and exit.
- **Automatically send voice messages in chat section**: When off (default), holding Spacebar or clicking the mic in **Chat** transcribes into the input box; when on, it sends immediately as text.
- **Start with Windows** *(Electron)*: Registers Quixi to launch minimized in the system tray when you log in (`app.setLoginItemSettings`).
- **API Keys & AI Provider**:
  - Choose **Default LLM Provider** (`Groq`, `FreeModel`, or `Gemini`).
  - Enter **Groq API Key**, **FreeModel API Key**, **Gemini API Key**, and optional **Spotify Client ID (PKCE)** directly in the UI — stored in SQLite (`app_settings`) so you never need to edit `.env` files manually.

---

## 2. Voice

- **Enable spoken responses**: Master toggle for TTS output.
- **Automatic speech playback**: Automatically read new replies aloud (manual per-message **Speak** button still works when spoken responses are enabled).
- **Voice & Preview**: Select from **Edge Neural** voices, **Windows Speech** voices, or **Web Speech** voices (shown with name and language), and click **Preview** to test before saving.
- **Speech Rate (`-10..10`), Pitch (`0.5..2.0`), and Volume (`0..100%`)**.
- **Wake word (`"Hey Quixi"`)** *(Electron)*: Enable or disable background wake-word listening.

---

## 3. Apps

- **Spotify Integration**: Connect or disconnect your Spotify account via OAuth PKCE (`http://127.0.0.1:3001/api/spotify/callback`).
- **Add from Installed Apps**: Search Windows Start Menu apps and Steam games, add optional comma-separated voice aliases, and click **Add**.
- **Browse `.exe`** *(Electron)*: Pick any standalone executable directly.
- **Currently Allowed**: View all allowlisted apps, types, and aliases, or remove any app.

---

## 4. Privacy

- **Privacy mode (Mute mic)** *(Electron)*: Immediately releases the microphone hardware stream, pauses wake-word detection, and blocks `Ctrl+Shift+Space` mic capture (also toggleable from the header, system tray, or by voice via *"turn on privacy mode"*).
- **Clear conversation history**: Permanently deletes all locally stored conversations and messages from SQLite (`DELETE /api/chat/conversations/all`).
