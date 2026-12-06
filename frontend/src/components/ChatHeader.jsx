import { Bot, RotateCcw } from 'lucide-react';

export default function ChatHeader({ status, hasMessages, onReset }) {
  const statusLabel =
    status === 'loading' ? 'Thinking...' : status === 'error' ? 'Attention needed' : 'Ready';

  const dotClass =
    status === 'loading'
      ? 'status-dot status-dot--loading'
      : status === 'error'
        ? 'status-dot status-dot--error'
        : 'status-dot';

  return (
    <header className="chat-header">
      <div className="chat-header-left">
        <div className="brand-mark" aria-hidden="true">
          <Bot size={18} strokeWidth={2} />
        </div>
        <div className="chat-title-group">
          <h1 className="chat-title">Personal AI Assistant</h1>
          <div className="status-badge" aria-live="polite">
            <span className={dotClass} aria-hidden="true" />
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        className="reset-btn"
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
