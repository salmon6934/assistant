import { Bot, Brain, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';

export default function ChatHeader({
  status,
  hasMessages,
  onReset,
  onOpenMemory,
  isSpeaking = false,
  isMuted = false,
  onToggleMute,
  onStopSpeaking,
}) {
  const statusLabel =
    status === 'loading' ? 'Thinking...' : status === 'error' ? 'Attention needed' : 'Ready';

  const dotClass =
    status === 'loading'
      ? 'bg-blue-400 animate-pulse-dot'
      : status === 'error'
        ? 'bg-red-500'
        : 'bg-emerald-500';

  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[#1f293d] bg-[#0b0e14] px-4 py-3.5 sm:px-5">
      <div className="flex items-center gap-3">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#1f293d] bg-[#171e2e] text-blue-400"
          aria-hidden="true"
        >
          <Bot size={18} strokeWidth={2} />
        </div>
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[15px] font-semibold tracking-[-0.015em] text-[#eef2f7]">
            Personal AI Assistant
          </h1>
          <div className="inline-flex items-center gap-1.5 text-xs text-[#9aa7bd]" aria-live="polite">
            <span className={`h-[7px] w-[7px] rounded-full ${dotClass}`} aria-hidden="true" />
            <span>{isSpeaking ? 'Speaking...' : statusLabel}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isSpeaking && (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[13px] font-medium text-amber-200 transition-colors duration-150 hover:bg-amber-500/25"
            onClick={onStopSpeaking}
            title="Stop speaking"
          >
            <Square size={12} fill="currentColor" aria-hidden="true" />
            <span>Stop</span>
          </button>
        )}

        <button
          type="button"
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
            isMuted
              ? 'border-[#1f293d] bg-[#111622] text-[#6c7a93] hover:border-[#2f3e5c] hover:text-[#eef2f7]'
              : 'border-[#1f293d] bg-[#111622] text-[#9aa7bd] hover:border-[#2f3e5c] hover:bg-[#1e2638] hover:text-[#eef2f7]'
          }`}
          onClick={onToggleMute}
          title={isMuted ? 'Unmute assistant speech' : 'Mute assistant speech'}
          aria-label={isMuted ? 'Unmute assistant speech' : 'Mute assistant speech'}
        >
          {isMuted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1f293d] bg-[#111622] px-3 py-1.5 text-[13px] font-medium text-[#9aa7bd] transition-colors duration-150 hover:border-[#2f3e5c] hover:bg-[#1e2638] hover:text-[#eef2f7]"
          onClick={onOpenMemory}
          title="Inspect and manage personal memories"
        >
          <Brain size={14} aria-hidden="true" />
          <span>Memory</span>
        </button>

        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1f293d] bg-[#111622] px-3 py-1.5 text-[13px] font-medium text-[#9aa7bd] transition-colors duration-150 hover:border-[#2f3e5c] hover:bg-[#1e2638] hover:text-[#eef2f7] disabled:cursor-not-allowed disabled:opacity-45"
          onClick={onReset}
          disabled={!hasMessages || status === 'loading'}
          title="Start a new conversation"
        >
          <RotateCcw size={14} aria-hidden="true" />
          <span>New chat</span>
        </button>
      </div>
    </header>
  );
}
