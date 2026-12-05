# Project Scope (v1 MVP)

## 1. Initial Feature List (Included in v1)

1. **Desktop Application (Electron + React + Vite)**
   - Windows 10/11 desktop chat interface
   - System-tray mode and background operation
   - Global keyboard shortcut activation
   - Assistant status indicator and settings page

2. **Voice Interaction**
   - Local speech-to-text (`whisper.cpp` or `faster-whisper`)
   - Push-to-talk and visible microphone indicator
   - Local/Windows text-to-speech (Windows Speech or Piper) with mute & stop controls

3. **LLM Integration & Failover**
   - Common provider adapter interface
   - Cloud providers: Groq (primary), Google Gemini, OpenAI
   - Local inference: Ollama (with local-only mode and privacy-aware routing)
   - LLM gateway with bounded retries, HTTP 429 cooldowns, and automatic backup failover

4. **Controlled Tool Execution**
   - Schema-validated tool registry with execution logging and approval gates
   - Open allowlisted applications & validated websites
   - Search approved local folders (metadata only, sensitive dirs excluded)
   - Read and summarize local documents (local text extraction & chunking)
   - Basic Playwright browser automation (with confirmation before form submission)
   - Notes and task management (SQLite)

5. **Memory, Persistence & Productivity**
   - SQLite persistence for conversations, messages, notes, tasks, reminders, and settings
   - Explicit user-controlled personal memory (create, retrieve, edit, delete)
   - Reminders and scheduled notifications
   - Interview preparation mode (role/difficulty selection, adaptive follow-ups, evaluation report)

---

## 2. Out of Scope for v1 (Future Enhancements)

- Wake-word detection (optional/advanced; deferred unless trivial)
- Autonomous multi-hour tasks
- Advanced computer vision / screen understanding
- Fully autonomous desktop control
- Arbitrary operating-system shell command execution by the LLM
