import { useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export default function ChatInput({ value, onChange, onSend, isLoading }) {
  const textareaRef = useRef(null);
  const [emptyHint, setEmptyHint] = useState(false);

  const trimmed = value.trim();
  const canSend = trimmed.length > 0 && !isLoading;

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
    if (isLoading) return;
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

  return (
    <footer className="shrink-0 border-t border-[#1f293d] bg-[#0b0e14] px-4 pt-3 pb-4.5 sm:px-5">
      <div className="flex items-end gap-2.5 rounded-xl border border-[#1f293d] bg-[#111622] px-3 py-2.5 transition-colors duration-150 focus-within:border-[#3b82f6]">
        <textarea
          ref={textareaRef}
          className="max-h-40 min-h-6 flex-1 resize-none border-none bg-transparent py-0.5 text-[14.5px] leading-normal text-[#eef2f7] outline-none placeholder:text-[#6c7a93]"
          rows={1}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder="Message your assistant..."
          aria-label="Message input"
          disabled={isLoading}
        />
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
      <div className="mt-1.5 flex items-center justify-between px-1 text-xs text-[#6c7a93]">
        <span className={emptyHint ? 'text-amber-400' : ''}>
          {emptyHint ? 'Enter a message before sending.' : 'Press Enter to send, Shift+Enter for a new line.'}
        </span>
      </div>
    </footer>
  );
}
