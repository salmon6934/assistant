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
    <footer className="composer-wrap">
      <div className="composer-box">
        <textarea
          ref={textareaRef}
          className="composer-input"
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
          className="send-btn"
          onClick={submitMessage}
          disabled={!canSend}
          aria-label="Send message"
          title="Send message"
        >
          <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      <div className="composer-footer">
        <span className={emptyHint ? 'composer-hint--warn' : ''}>
          {emptyHint ? 'Enter a message before sending.' : 'Press Enter to send, Shift+Enter for a new line.'}
        </span>
      </div>
    </footer>
  );
}
