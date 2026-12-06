import { useState } from 'react';
import ChatHeader from './components/ChatHeader.jsx';
import MessageList from './components/MessageList.jsx';
import ChatInput from './components/ChatInput.jsx';

function formatTimestamp(date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSend = (text) => {
    const cleanText = text.trim();
    if (!cleanText || isLoading) return;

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

    // Local preview response until Express backend is connected in Task 1.4
    setTimeout(() => {
      try {
        if (cleanText.toLowerCase() === '/error') {
          throw new Error('Simulated assistant error. Please try again.');
        }

        const assistantMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: `Received: "${cleanText}"\n\nBackend API integration will be connected in Task 1.4.`,
          timestamp: formatTimestamp(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } catch (err) {
        setError(err.message || 'Unable to generate a response.');
      } finally {
        setIsLoading(false);
      }
    }, 350);
  };

  const handleReset = () => {
    if (isLoading) return;
    setMessages([]);
    setError(null);
    setInput('');
  };

  const status = error ? 'error' : isLoading ? 'loading' : 'ready';

  return (
    <div className="app-shell">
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
