import { useEffect, useRef } from 'react';
import { AlertCircle, Bot, User, X } from 'lucide-react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

const QUICK_PROMPTS = [
  'Summarize my notes from today',
  'Help me practice a behavioral interview',
  'What can you help me with?',
];

export default function MessageList({
  messages,
  isLoading,
  error,
  onDismissError,
  onSelectPrompt,
}) {
  const listRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, error]);

  useGSAP(
    () => {
      if (messages.length === 0) return;

      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const items = listRef.current?.querySelectorAll('.message-row');
        const lastItem = items?.[items.length - 1];
        if (lastItem) {
          gsap.fromTo(
            lastItem,
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: 0.22, ease: 'power2.out', clearProps: 'transform,opacity' }
          );
        }
      });

      return () => mm.revert();
    },
    { scope: listRef, dependencies: [messages.length] }
  );

  return (
    <main className="message-list" ref={listRef} aria-label="Conversation messages">
      {messages.length === 0 && !isLoading ? (
        <section className="empty-state" aria-label="Welcome">
          <div className="empty-state-icon" aria-hidden="true">
            <Bot size={24} strokeWidth={1.8} />
          </div>
          <h2 className="empty-state-heading">How can I help today?</h2>
          <p className="empty-state-sub">
            Ask a question, manage notes and tasks, search local documents, or start an interview
            practice session.
          </p>
          <div className="quick-prompts">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="quick-prompt-btn"
                onClick={() => onSelectPrompt(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </section>
      ) : (
        messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <article
              key={msg.id}
              className={`message-row ${isUser ? 'message-row--user' : 'message-row--assistant'}`}
            >
              <div
                className={`message-avatar ${isUser ? 'message-avatar--user' : 'message-avatar--assistant'}`}
                aria-hidden="true"
              >
                {isUser ? <User size={15} /> : <Bot size={15} />}
              </div>
              <div className="message-content-wrap">
                <div
                  className={`message-bubble ${isUser ? 'message-bubble--user' : 'message-bubble--assistant'}`}
                >
                  {msg.content}
                </div>
                <span className="message-meta">
                  {isUser ? 'You' : 'Assistant'} · {msg.timestamp}
                </span>
              </div>
            </article>
          );
        })
      )}

      {isLoading && (
        <div className="message-row message-row--assistant" aria-live="polite" aria-label="Assistant is thinking">
          <div className="message-avatar message-avatar--assistant" aria-hidden="true">
            <Bot size={15} />
          </div>
          <div className="message-content-wrap">
            <div className="message-bubble message-bubble--assistant">
              <div className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="error-banner" role="alert">
          <div className="error-banner-left">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="error-dismiss-btn"
            onClick={onDismissError}
            aria-label="Dismiss error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div ref={bottomRef} />
    </main>
  );
}
