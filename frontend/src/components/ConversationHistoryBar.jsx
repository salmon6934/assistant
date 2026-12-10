import { useEffect } from 'react';
import { History, Plus, X } from 'lucide-react';

function formatRelativeDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ConversationHistoryBar({
  newLabel = 'New Chat',
  historyLabel = 'History',
  showNewButton = true,
  modalOnly = false,
  conversations = [],
  activeId,
  historyOpen,
  onToggleHistory,
  onNewConversation,
  onSelectConversation,
}) {
  useEffect(() => {
    if (!historyOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onToggleHistory?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyOpen, onToggleHistory]);

  return (
    <>
      {!modalOnly && (
        <div className="flex shrink-0 items-center justify-between border-b border-[#2d1b21] bg-[#100b0d] px-4 py-2 sm:px-5">
          {showNewButton ? (
            <button
              type="button"
              onClick={onNewConversation}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#42262f] bg-[#1c1216] px-2.5 py-1.5 text-xs font-medium text-[#f5eded] transition-colors hover:border-[#d04050]/40 hover:bg-[#28171d]"
            >
              <Plus size={13} />
              <span>{newLabel}</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onToggleHistory}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2d1b21] bg-[#140e10] px-2.5 py-1.5 text-xs font-medium text-[#b89ea4] transition-colors hover:border-[#4a2b35] hover:text-[#f5eded]"
          >
            <History size={13} />
            <span>
              {historyLabel} ({conversations.length})
            </span>
          </button>
        </div>
      )}

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={historyLabel}
          onClick={onToggleHistory}
        >
          <div
            className="flex max-h-[70vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#3a2229] bg-[#100b0d] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2d1b21] px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#f5eded]">
                <History size={15} className="text-[#e05a68]" />
                <span>{historyLabel}</span>
              </div>
              <button
                type="button"
                onClick={onToggleHistory}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#2d1b21] bg-[#140e10] text-[#b89ea4] hover:text-[#f5eded]"
                aria-label={`Close ${historyLabel}`}
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {conversations.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84686f]">No saved history yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {conversations.map((conv) => {
                    const isActive = conv.id === activeId;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors ${
                          isActive
                            ? 'border border-[#d04050]/35 bg-[#c03040]/18 text-[#f5eded]'
                            : 'border border-transparent bg-[#140e10]/60 text-[#b89ea4] hover:bg-[#1d1317] hover:text-[#f5eded]'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {conv.title || 'Untitled conversation'}
                        </span>
                        <span className="shrink-0 text-[11px] text-[#84686f]">
                          {conv.messageCount} msgs · {formatRelativeDate(conv.updatedAt)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
