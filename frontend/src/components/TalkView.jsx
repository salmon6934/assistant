import { Loader2, Mic, Square } from 'lucide-react';
import AsciiOrb from './AsciiOrb.jsx';
import ConversationHistoryBar from './ConversationHistoryBar.jsx';

function formatSeconds(sec = 0) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function TalkView({
  error,
  onDismissError,
  conversations,
  activeConversationId,
  historyOpen,
  onToggleHistory,
  onSelectConversation,
  isRecording,
  isTranscribing,
  isLoading,
  isSpeaking = false,
  voiceLevel = 0,
  recordingSeconds,
  micError,
  lastVoiceLatency,
  onStartRecording,
  onStopRecording,
}) {
  const visualizerState = isSpeaking
    ? 'speaking'
    : isTranscribing || isLoading
      ? 'thinking'
      : isRecording
        ? 'listening'
        : 'idle';

  const statusText = isSpeaking
    ? 'Speaking...'
    : isTranscribing
      ? 'Transcribing...'
      : isLoading
        ? 'Thinking...'
        : isRecording
          ? `Listening · ${formatSeconds(recordingSeconds)}`
          : 'Ready to talk';

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#080708]">
      <div className="border-b border-[#2d1b21] px-5 py-4">
        <h2 className="m-0 text-base font-semibold text-[#f5eded]">Talk</h2>
        <p className="m-0 mt-0.5 text-xs text-[#b89ea4]">
          Hands-free voice conversations with Quixi
        </p>
      </div>

      <ConversationHistoryBar
        historyLabel="Voice History"
        modalOnly
        conversations={conversations}
        activeId={activeConversationId}
        historyOpen={historyOpen}
        onToggleHistory={onToggleHistory}
        onSelectConversation={onSelectConversation}
      />

      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 py-6">
        <div className="flex items-center justify-center">
          <AsciiOrb
            state={visualizerState}
            size={260}
            fontSize={7}
            color="#e05a68"
            glow={0.55}
            level={isRecording ? voiceLevel : isSpeaking ? 0.65 : 0}
          />
        </div>

        <p className="m-0 text-sm font-medium text-[#b89ea4]">{statusText}</p>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="cursor-pointer font-semibold text-red-200 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {micError && <p className="m-0 text-center text-xs text-red-400">{micError}</p>}

        <button
          type="button"
          disabled={isLoading || isTranscribing}
          onClick={isRecording ? onStopRecording : onStartRecording}
          title={isRecording ? 'Stop recording' : 'Tap to talk'}
          aria-label={isRecording ? 'Stop recording' : 'Tap to talk'}
          className={`inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-full text-white transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
            isRecording
              ? 'bg-red-600 shadow-[0_0_24px_rgba(220,38,38,0.4)] hover:bg-red-500'
              : 'bg-[#c03040] shadow-[0_0_20px_rgba(192,48,64,0.35)] hover:bg-[#d04050]'
          }`}
        >
          {isTranscribing || isLoading ? (
            <Loader2 size={20} className="animate-spin" />
          ) : isRecording ? (
            <Square size={18} fill="currentColor" />
          ) : (
            <Mic size={22} />
          )}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#84686f]">
          <span>Hold Spacebar to talk · Say &ldquo;Hey Quixi&rdquo; anytime</span>
          {lastVoiceLatency && (
            <span className="text-[#9e8289]">
              STT {lastVoiceLatency.sttMs}ms · LLM {lastVoiceLatency.llmMs}ms
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
