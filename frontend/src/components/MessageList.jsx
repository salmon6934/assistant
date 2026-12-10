import { useEffect, useRef } from 'react';
import { AlertCircle, Check, User, Volume2, Wrench, X } from 'lucide-react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

export default function MessageList({
  messages,
  isLoading,
  error,
  onDismissError,
  onSpeakMessage,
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
    <main
      className="flex flex-1 flex-col gap-[18px] overflow-y-auto px-4 py-6 sm:px-5"
      ref={listRef}
      aria-label="Conversation messages"
    >
      {messages.length === 0 && !isLoading ? (
        <section className="my-auto flex flex-col items-center px-4 py-8 text-center" aria-label="Welcome">
          <div
            className="mb-4 flex h-12 w-12 items-center justify-center overflow-hidden rounded-[14px] border border-[#2d1b21] bg-[#1b1215]"
          >
            <img src="./logo.png" alt="Quixi" className="h-9 w-9 object-contain" />
          </div>
          <h2 className="m-0 mb-2 text-xl font-semibold tracking-[-0.02em] text-[#f5eded]">
            How can I help today?
          </h2>
          <p className="m-0 max-w-[46ch] text-sm text-[#b89ea4]">
            Ask a question, manage notes and reminders, or search local documents.
          </p>
        </section>
      ) : (
        messages.map((msg) => {
          const isUser = msg.role === 'user';
          const hasTools = !isUser && Array.isArray(msg.toolsUsed) && msg.toolsUsed.length > 0;

          return (
            <article
              key={msg.id}
              className={`message-row flex w-full max-w-full items-start gap-3 sm:max-w-[72ch] ${
                isUser ? 'flex-row-reverse self-end' : 'self-start'
              }`}
            >
              <div
                className={`mt-0.5 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border ${
                  isUser
                    ? 'border-[#56222c] bg-[#2b1218] text-[#f08088]'
                    : 'border-[#2d1b21] bg-[#140e10] text-[#e05a68]'
                }`}
                aria-hidden="true"
              >
                {isUser ? <User size={15} /> : <img src="./logo.png" alt="Quixi" className="h-5 w-5 object-contain" />}
              </div>
              <div className={`flex min-w-0 flex-col gap-1 ${isUser ? 'items-end' : ''}`}>
                <div className="flex items-start gap-2">
                  <div
                    className={`rounded-xl border px-[15px] py-[11px] text-[14.5px] leading-[1.55] break-words whitespace-pre-wrap text-[#f5eded] ${
                      isUser
                        ? 'border-[#2a3f6b] bg-[#2b1218]'
                        : 'border-[#2d1b21] bg-[#140e10]'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {!isUser && (
                    <div className="mt-1 flex shrink-0 items-center gap-1.5">
                      {onSpeakMessage && (
                        <button
                          type="button"
                          onClick={() => onSpeakMessage(msg.content)}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#2d1b21] bg-[#140e10] text-[#b89ea4] transition-colors duration-150 hover:border-[#522f3a] hover:bg-[#1d1317] hover:text-[#e05a68]"
                          aria-label="Read reply aloud"
                          title="Read reply aloud"
                        >
                          <Volume2 size={13} aria-hidden="true" />
                        </button>
                      )}

                      {hasTools && (
                        <div className="group relative">
                          <button
                            type="button"
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#2d1b21] bg-[#140e10] text-[#b89ea4] transition-colors duration-150 hover:border-[#522f3a] hover:bg-[#1d1317] hover:text-[#e05a68]"
                            aria-label={`Tools used: ${msg.toolsUsed.map((t) => t.name).join(', ')}`}
                          >
                            <Wrench size={13} aria-hidden="true" />
                          </button>

                          <div
                            role="tooltip"
                            className="pointer-events-none absolute top-full right-0 z-20 mt-1.5 w-max max-w-[260px] rounded-lg border border-[#472933] bg-[#1d1317] p-2.5 text-xs text-[#f5eded] opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100"
                          >
                            <div className="mb-1.5 font-medium text-[#b89ea4]">Tools used</div>
                            <ul className="m-0 flex list-none flex-col gap-1 p-0">
                              {msg.toolsUsed.map((tool, idx) => (
                                <li
                                  key={`${tool.name}-${idx}`}
                                  className="flex items-center justify-between gap-3 font-mono text-[11.5px]"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-[#f5eded]">
                                    {tool.ok ? (
                                      <Check size={12} className="text-emerald-400" aria-hidden="true" />
                                    ) : (
                                      <X size={12} className="text-red-400" aria-hidden="true" />
                                    )}
                                    <span>{tool.name}</span>
                                  </span>
                                  {typeof tool.durationMs === 'number' && (
                                    <span className="text-[#84686f]">{tool.durationMs}ms</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <span className="px-0.5 font-mono text-[11px] text-[#84686f]">
                  {isUser ? 'You' : 'Quixi'} · {msg.timestamp}
                </span>
              </div>
            </article>
          );
        })
      )}

      {isLoading && (
        <div
          className="message-row flex w-full max-w-full items-start gap-3 self-start sm:max-w-[72ch]"
          aria-live="polite"
          aria-label="Quixi is thinking"
        >
          <div
            className="mt-0.5 flex h-[30px] w-[30px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#2d1b21] bg-[#140f11]"
            aria-hidden="true"
          >
            <img src="./logo.png" alt="Quixi" className="h-5 w-5 object-contain" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="rounded-xl border border-[#2d1b21] bg-[#140e10] px-[15px] py-[11px]">
              <div className="inline-flex items-center gap-1.5 px-0.5 py-1" aria-hidden="true">
                <span className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-[#b89ea4]" />
                <span
                  className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-[#b89ea4]"
                  style={{ animationDelay: '0.15s' }}
                />
                <span
                  className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-[#b89ea4]"
                  style={{ animationDelay: '0.3s' }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          className="flex items-center justify-between gap-3 rounded-lg border border-red-500/35 bg-red-500/12 px-3.5 py-2.5 text-[13.5px] text-red-200"
          role="alert"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center justify-center rounded-md p-1 text-red-200 hover:bg-red-500/20"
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
