# Voice, Wake Word & Audio Pipeline

Quixi supports hands-free wake-word activation, global shortcut listening, push-to-talk, and neural text-to-speech.

---

## 1. Wake Word (`"Hey Quixi"` / `"OK Quixi"` / `"Hi Quixi"`)

- **Always-ready background listener** (`desktop/overlay.html`):
  - Uses a continuous `AudioContext` + `ScriptProcessorNode` (`2048` frames) keeping a **0.55-second pre-roll PCM buffer** in memory (~0% Whisper CPU during silence) with the `108×108` crimson `AsciiOrb` inside a rounded `196×196` dark card and chunked floating captions (`4–5` words synced to playback).
  - When mic RMS crosses `SPEECH_RMS_THRESHOLD = 0.030`, it captures the pre-roll + speech and encodes a **`16 kHz` mono `audio/wav`** (`encodeWav16k`) so `"Hey"`/`"OK"` is never clipped.
  - **Speaker echo & noise filtering**: Requests `echoCancellation: true`, `noiseSuppression: true`, and `autoGainControl: true` on `getUserMedia()`, requires `speechDurationMs >= 200` and `blob.size >= 4000`, uses `hotwords="Quixi"` (with empty `initial_prompt` and `condition_on_previous_text=False`) on `tiny.en`, and discards segments with `no_speech_prob > 0.50` or `avg_logprob < -0.85` in `voice/voice_worker.py`.
  - **Wake-word matching**: `WAKE_WORD_RE` requires a wake prefix (`hey`, `hi`, `hello`, `ok`, `okay`, `take`) + `"Quixi"` (or close phonetic variants), rejecting standalone `"Quixi"` mentions.
- **Voice shortcuts**:
  - Saying **"enter interview mode"** switches the main window directly to the **Interview** tab (`desktop:open-section` / `clientAction.navigateSection`).
  - Saying **"turn on privacy mode"** mutes the mic and disables wake-word listening.
- **Two ways to speak**:
  - **Single breath**: *"Hey Quixi, open Discord"* → executes immediately.
  - **Pause after wake word**: *"Hey Quixi"* → Quixi replies *"Yes Boss?"* (non-blocking at `1.3×` playback speed so you can speak immediately), shows the animated listening orb, and records your command with a **`1s` silence-stop** threshold.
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
  - Prewarms `"Yes <userName>?"` plus all `10` start and `10` stop greetings at startup (`POST /api/voice/tts/prewarm`) and clears/re-caches only when `voiceName` changes in Settings (`before-quit` allows up to `7s` so exit greetings finish cleanly).
  - **Resource footprint:** `0 bytes` disk, `0%` idle CPU, `~11 KB` per phrase (`<1 MB` typical, capped at roughly `2–6 MB` worst-case).
- **Plain-Text & End-of-Reply Addressing**: System prompt enforces plain text without URLs or markdown (`**bold**`), places `userName` at the end of replies with natural comma pacing, and TTS sanitizers strip any URLs or markdown symbols.
- **Voice-Activated Privacy Mode**: Saying *"Hey Quixi, turn on privacy mode"* (or via `set_privacy_mode`) mutes the mic immediately.
- **Local Neural (`kokoro-onnx` `int8`)**:
  - Bundled `kokoro-v1.0.int8.onnx` (`88.1 MB`) + `voices-v1.0.bin` (`26.9 MB`) in `voice/models/kokoro/`, exposing 8 voices (`af_bella`, `af_heart`, `af_nicole`, `af_sky`, `am_adam`, `am_michael`, `bf_emma`, `bm_george`) plus 8 pre-rendered instant preview WAVs (`voice/models/kokoro/previews/`).
  - **10-minute keep-warm lifecycle (`voice_worker.py`)**: Warms up on app launch, stays warm (`~669ms` synthesis, `381 MB` Python RSS) for `10` minutes (`KOKORO_IDLE_TTL_SECONDS = 600`), unloads (`_kokoro = None; gc.collect()`) after `10` minutes of inactivity, and re-warms automatically on the next call.
- **Offline Fallback**: Automatically falls back to **Kokoro (`af_bella`)** when Edge TTS is unreachable, and then to **Windows Speech (`System.Speech` via `voice/tts_speak.ps1`)** if needed.
- **Web Speech**: Browser `SpeechSynthesis` voices are also supported when selected in Settings.
