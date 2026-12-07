import { useRef, useState } from 'react';
import ChatHeader from './components/ChatHeader.jsx';
import MessageList from './components/MessageList.jsx';
import ChatInput from './components/ChatInput.jsx';
import { resetConversation, sendChatMessage } from './services/api.js';

function formatTimestamp(isoOrDate = new Date()) {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const inFlightRef = useRef(false);

  const handleSend = async (text) => {
    const cleanText = text.trim();
    if (!cleanText || isLoading || inFlightRef.current) return;

    inFlightRef.current = true;

    const userMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: cleanText,
      timestamp: formatTimestamp(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setError(null);
    setIsLoading(true);

    try {
      const data = await sendChatMessage({
        message: cleanText,
        conversationId,
      });

      if (data.conversationId && data.conversationId !== conversationId) {
        setConversationId(data.conversationId);
      }

      const assistantMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.reply,
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
        timestamp: formatTimestamp(data.timestamp),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Unable to reach the assistant backend.');
      }
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    if (isLoading || inFlightRef.current) return;
    resetConversation(conversationId);
    setConversationId(crypto.randomUUID());
    setMessages([]);
    setError(null);
    setInput('');
  };

  const status = error ? 'error' : isLoading ? 'loading' : 'ready';

  return (
    <div className="mx-auto flex h-screen max-w-[960px] flex-col bg-[#0b0e14]">
      <ChatHeader status={status} hasMessages={messages.length > 0} onReset={handleReset} />
      <MessageList
        messages={messages}
        isLoading={isLoading}
        error={error}
        onDismissError={() => setError(null)}
        onSelectPrompt={handleSend}
      />
      <ChatInput value={input} onChange={setInput} onSend={handleSend} isLoading={isLoading} />
    </div>
  );
}
