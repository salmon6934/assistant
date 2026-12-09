# Voice, Wake Word & Audio Pipeline

Quixi supports hands-free wake-word activation, global shortcut listening, push-to-talk, and neural text-to-speech.

---

## 1. Wake Word (`"Quixi"` / `"Hey Quixi"` / `"OK Quixi"`)

- **Always-ready background listener** (`desktop/overlay.html`):
  - Uses a lightweight `AudioContext` + `AnalyserNode` polling mic RMS volume every `100ms` (~0% idle CPU; Whisper is **not** called during silence).
  - **Noise filtering**: Requires **2 consecutive `100ms` frames (`200ms+`)** above `SPEECH_RMS_THRESHOLD = 0.018` before capturing a short clip.
  - Sends the clip to `POST /api/voice/transcribe?model=tiny.en` for fast wake-word detection, matching `"Quixi"`, `"Hey Quixi"`, `"OK Quixi"`, and common phonetic variants (`quixy`, `quicksy`, `quick see`, etc.).
- **Two ways to speak**:
  - **Single breath**: *"Hey Quixi, open Discord"* → executes immediately.
  - **Pause after wake word**: *"Hey Quixi"* → Quixi replies *"Yes Boss?"* (using your configured name), shows the animated top-of-screen listening pill, and records your command with a **`1s` silence-stop** threshold.
  - **Cancel / false-wake phrases**: Saying `"nothing"`, `"do nothing"`, `"false alarm"`, `"never mind"`, etc. cancels before calling the LLM and returns silently to background mode.
  - **Silent timeout**: If no speech is detected within `4s`, Quixi skips STT/LLM and silently returns to background mode.
- **Auto-listen on follow-up questions**:
  - When the assistant asks a clarifying or follow-up question (`expectsFollowUp: true` via `[[STATUS:FOLLOWUP]]`), Quixi automatically re-opens the mic after TTS playback finishes (`"Waiting for your reply..."`, up to `5` consecutive turns) without requiring the wake word again.

---

## 2. Global Shortcut & Push-to-Talk

- **Global Shortcut**: `Ctrl+Shift+Space` activates the floating listening pill from anywhere on Windows, even while Quixi is minimized to the tray.
- **Push-to-Talk**: Inside the main chat window, hold `Space` (outside text inputs) to record and release to send.

---

## 3. Speech-to-Text (`backend/src/voice/sttService.js`)

- Powered locally by **`faster-whisper`** (`voice/stt_transcribe.py`, `vad_filter=True`, `int8` on CPU).
- Uses **`tiny.en`** for fast wake-word checks and **`base.en`** for full command transcription (`POST /api/voice/converse`).
- Bundles **`ffmpeg-static`** to convert browser `audio/webm` recordings to 16 kHz mono PCM WAV without requiring a separate system FFmpeg install.
- Biases Whisper's `--prompt` with `"Hey Quixi, OK Quixi."` and your allowlisted app names from `apps.json`.

---

## 4. Text-to-Speech (`backend/src/voice/ttsService.js`)

- **Primary (Online Neural Streaming)**: **`edge-tts`** via the persistent Python worker (`voice/voice_worker.py`, `tts_edge_stream`), defaulting to **`en-US-AvaMultilingualNeural`** with 8 curated neural voices (`Aria`, `Jenny`, `Andrew`, `Guy`, `Sonia`, `Neerja`, `Prabhat`). Audio chunks stream directly over `GET /api/voice/tts` so playback starts on the first MP3 chunk without temp files.
- **Voice-Scoped In-Memory Cache & Prewarm**:
  - Caches short phrases (≤`220` chars, up to `80` LRU entries) in RAM keyed by `voice|rate|volume|text` (`X-TTS-Cache: HIT` in `0ms`).
  - Prewarms `"Yes <userName>?"` at startup (`POST /api/voice/tts/prewarm`) and clears/re-caches only when the selected `voiceName` changes in Settings.
- **Natural End-of-Reply Addressing**: System prompt places your configured `userName` at the end of replies (e.g., `"It is 3:40 AM, Boss."`) with natural comma pacing preserved.
- **Offline Fallback**: Automatically falls back to **Windows Speech (`System.Speech` via `voice/tts_speak.ps1`)** using SSML `<break time="150ms"/>` for natural comma pacing whenever offline or when a Windows SAPI5 voice is chosen.
- **Web Speech**: Browser `SpeechSynthesis` voices are also supported when selected in Settings.
