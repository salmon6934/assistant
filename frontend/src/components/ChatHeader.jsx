import { Bot, RotateCcw } from 'lucide-react';

export default function ChatHeader({ status, hasMessages, onReset }) {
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
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>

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
    </header>
  );
}
