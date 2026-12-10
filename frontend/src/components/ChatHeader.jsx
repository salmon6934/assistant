import { History, Mic, MicOff, Plus, Square } from 'lucide-react';

export default function ChatHeader({
  activeSection = 'chat',
  isSpeaking = false,
  onStopSpeaking,
  isElectron = false,
  privacyMode = false,
  onTogglePrivacy,
  onNewChat,
  onToggleHistory,
  historyCount = 0,
}) {
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[#2d1b21] bg-[#080708] px-4 py-3.5 sm:px-5">
      <div className="flex items-center gap-3">
        <div
          className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-[10px] border border-[#2d1b21] bg-[#1b1215]"
        >
          <img src="./logo.png" alt="Quixi" className="h-7 w-7 object-contain" />
        </div>
        <h1 className="m-0 text-[15px] font-semibold tracking-[-0.015em] text-[#f5eded]">
          Quixi
        </h1>
      </div>

      <div className="flex items-center gap-2">
        {activeSection === 'chat' && (
          <>
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#42262f] bg-[#1c1216] px-2.5 py-1.5 text-xs font-medium text-[#f5eded] transition-colors hover:border-[#d04050]/45 hover:bg-[#28171d]"
              title="Start a new chat"
            >
              <Plus size={13} aria-hidden="true" />
              <span className="hidden sm:inline">New Chat</span>
            </button>
            <button
              type="button"
              onClick={onToggleHistory}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2d1b21] bg-[#140e10] px-2.5 py-1.5 text-xs font-medium text-[#b89ea4] transition-colors hover:border-[#4a2b35] hover:text-[#f5eded]"
              title="Open chat history"
            >
              <History size={13} aria-hidden="true" />
              <span className="hidden sm:inline">History ({historyCount})</span>
            </button>
          </>
        )}

        {activeSection === 'talk' && (
          <button
            type="button"
            onClick={onToggleHistory}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2d1b21] bg-[#140e10] px-2.5 py-1.5 text-xs font-medium text-[#b89ea4] transition-colors hover:border-[#4a2b35] hover:text-[#f5eded]"
            title="Open voice history"
          >
            <History size={13} aria-hidden="true" />
            <span className="hidden sm:inline">History ({historyCount})</span>
          </button>
        )}

        {isElectron && (
          <button
            type="button"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
              privacyMode
                ? 'border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25'
                : 'border-[#2d1b21] bg-[#140e10] text-[#b89ea4] hover:border-[#4a2b35] hover:bg-[#27171c] hover:text-[#f5eded]'
            }`}
            onClick={onTogglePrivacy}
            title={privacyMode ? 'Disable privacy mode (enable mic)' : 'Enable privacy mode (mute mic)'}
            aria-label={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
          >
            {privacyMode ? <MicOff size={14} aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
            <span className="hidden sm:inline">{privacyMode ? 'Privacy' : 'Mic On'}</span>
          </button>
        )}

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
      </div>
    </header>
  );
}
