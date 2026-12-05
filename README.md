# Personal Desktop AI Assistant

A persistent, voice-enabled personal AI assistant for Windows 10/11 built with React, Vite, Electron, Node.js, Express, and SQLite. It supports text and voice interaction, multi-provider LLM routing with automatic failover, controlled tool execution, and persistent user-controlled memory.

## Project Structure

```text
AIassistant/
├── frontend/                  # React + Vite desktop chat & settings UI
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── hooks/
│       └── services/
├── backend/                   # Node.js + Express assistant backend
│   └── src/
│       ├── assistant/
│       ├── llm/
│       │   └── providers/
│       ├── tools/
│       ├── memory/
│       ├── voice/
│       ├── database/
│       └── routes/
├── desktop/                   # Electron main process, preload, and tray integration
├── voice/                     # Local STT (Whisper) and TTS (Windows Speech / Piper) assets & scripts
├── tools/                     # Standalone tool definitions / helpers
├── database/                  # SQLite schema, migrations, and local DB storage
├── tests/                     # Unit, integration, and E2E tests
├── docs/                      # Project documentation (including scope)
├── .env.example
├── .gitignore
└── README.md
```

## Initial Feature List (MVP Scope)

- **Desktop Application:** Windows 10/11 Electron shell with chat interface, system-tray mode, background operation, global activation shortcut, and assistant status indicator.
- **Voice Interaction:** Local speech-to-text (`whisper.cpp` or `faster-whisper`), push-to-talk, transcript display, text-to-speech (Windows speech or Piper), and stop-speaking controls.
- **Multi-Provider LLM Gateway:** Support for Groq (primary), Google Gemini, OpenAI, and local Ollama models, with normalized responses/errors, retries, cooldowns, and automatic failover.
- **Controlled Tool System:** Schema-validated tool registry with approval gates and no arbitrary shell execution:
  - Open allowlisted applications and validated websites
  - Search approved local folders
  - Read and summarize local documents (chunked locally)
  - Create/list notes and tasks
  - Basic Playwright browser navigation & text extraction (with confirmation before form submission)
- **Memory & Persistence:** SQLite-backed conversation history, reminders/scheduling, and explicit user-controlled personal memory (inspect, edit, delete).
- **Interview Preparation Mode:** Role/difficulty selection, adaptive follow-up questions, answer evaluation, and session reports.
- **Privacy & Security:** Backend-only API keys, local-only mode, privacy-aware routing, sensitive-data redaction, and visible microphone indicators.

## Out of Scope for v1 (Future Enhancements)

- Wake-word detection (optional/advanced, deferred unless trivial)
- Autonomous multi-hour background tasks
- Advanced computer vision / screen understanding
- Fully autonomous desktop control
- Arbitrary OS shell command execution by the LLM
