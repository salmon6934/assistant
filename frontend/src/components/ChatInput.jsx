import { useRef, useState } from 'react';
import { ArrowUp, Loader2, Mic, Square } from 'lucide-react';

function formatSeconds(total) {
  const mins = Math.floor(total / 60);
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function ChatInput({
  value,
  onChange,
  onSend,
  isLoading,
  isRecording = false,
  isTranscribing = false,
  recordingSeconds = 0,
  micError = null,
  lastVoiceLatency = null,
  onStartRecording,
  onStopRecording,
}) {
  const textareaRef = useRef(null);
  const [emptyHint, setEmptyHint] = useState(false);

  const trimmed = value.trim();
  const canSend = trimmed.length > 0 && !isLoading && !isRecording && !isTranscribing;

  const adjustHeight = (el) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const handleChange = (e) => {
    if (emptyHint) setEmptyHint(false);
    onChange(e.target.value);
    adjustHeight(e.target);
  };

  const submitMessage = () => {
    if (isLoading || isRecording || isTranscribing) return;
    if (!trimmed) {
      setEmptyHint(true);
      textareaRef.current?.focus();
      return;
    }
    onSend(trimmed);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleMicToggle = () => {
    if (isRecording) {
      onStopRecording?.();
    } else {
      onStartRecording?.();
    }
  };

  return (
    <footer className="shrink-0 border-t border-[#1f293d] bg-[#0b0e14] px-4 pt-3 pb-4.5 sm:px-5">
      <div className="flex items-end gap-2 rounded-xl border border-[#1f293d] bg-[#111622] px-3 py-2.5 transition-colors duration-150 focus-within:border-[#3b82f6]">
        <textarea
          ref={textareaRef}
          className="max-h-40 min-h-6 flex-1 resize-none border-none bg-transparent py-0.5 text-[14.5px] leading-normal text-[#eef2f7] outline-none placeholder:text-[#6c7a93]"
          rows={1}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={
            isRecording
              ? 'Listening...'
              : isTranscribing
                ? 'Transcribing speech locally...'
                : 'Message your assistant...'
          }
          aria-label="Message input"
          disabled={isLoading || isTranscribing}
        />

        <button
          type="button"
          onClick={handleMicToggle}
          disabled={isLoading || isTranscribing}
          aria-label={isRecording ? 'Stop recording' : 'Start voice recording'}
          title={isRecording ? 'Stop recording' : 'Record voice input'}
          className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
            isRecording
              ? 'border-red-500/50 bg-red-500/20 text-red-300 hover:bg-red-500/30'
              : 'border-[#1f293d] bg-[#171e2e] text-[#9aa7bd] hover:border-[#334566] hover:text-[#eef2f7]'
          }`}
        >
          {isTranscribing ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : isRecording ? (
            <Square size={14} fill="currentColor" aria-hidden="true" />
          ) : (
            <Mic size={16} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#2563eb] text-white transition-all duration-150 hover:bg-[#1d4ed8] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={submitMessage}
          disabled={!canSend}
          aria-label="Send message"
          title="Send message"
        >
          <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#6c7a93]">
        <span className={micError ? 'text-red-300' : emptyHint ? 'text-amber-400' : ''}>
          {micError
            ? micError
            : emptyHint
              ? 'Enter a message before sending.'
              : 'Enter to send · Hold Space (outside box) for push-to-talk'}
        </span>

        <div className="flex items-center gap-3">
          {lastVoiceLatency && !isRecording && (
            <span className="font-mono text-[11px] text-[#6c7a93]">
              Voice: STT {lastVoiceLatency.sttMs}ms · LLM {lastVoiceLatency.llmMs}ms
            </span>
          )}

          {isRecording && (
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-red-300"
              aria-live="polite"
            >
              <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              <span>Mic active · {formatSeconds(recordingSeconds)}</span>
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}
