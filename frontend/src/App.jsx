import { useCallback, useEffect, useRef, useState } from 'react';
import ChatHeader from './components/ChatHeader.jsx';
import MessageList from './components/MessageList.jsx';
import ChatInput from './components/ChatInput.jsx';
import MemoryDrawer from './components/MemoryDrawer.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import {
  clearAllConversations,
  converseVoice,
  fetchConversationHistory,
  resetConversation,
  sendChatMessage,
} from './services/api.js';
import { useVoiceRecorder } from './hooks/useVoiceRecorder.js';
import { useSpeechPlayer } from './hooks/useSpeechPlayer.js';
import { useAppSettings } from './hooks/useAppSettings.js';

const ACTIVE_CONVERSATION_KEY = 'aiassistant:activeConversationId';

function getOrCreateConversationId() {
  try {
    const saved = localStorage.getItem(ACTIVE_CONVERSATION_KEY);
    if (saved) return saved;
    const fresh = crypto.randomUUID();
    localStorage.setItem(ACTIVE_CONVERSATION_KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function formatTimestamp(isoOrDate = new Date()) {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [conversationId, setConversationId] = useState(() => getOrCreateConversationId());
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lastVoiceLatency, setLastVoiceLatency] = useState(null);

  const { isElectron, settings, updateSettings } = useAppSettings();
  const inFlightRef = useRef(false);
  const requestAbortRef = useRef(null);
  const pttActiveRef = useRef(false);
  const speech = useSpeechPlayer(settings, updateSettings);

  const handleVoiceAudio = useCallback(
    async (audioBlob) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setError(null);
      setIsLoading(true);

      const controller = new AbortController();
      requestAbortRef.current = controller;

      let shouldFollowUp = false;
      let replyToSpeak = '';

      try {
        const data = await converseVoice(audioBlob, {
          conversationId,
          userName: settings.userName,
          signal: controller.signal,
        });

        if (data.conversationId && data.conversationId !== conversationId) {
          setConversationId(data.conversationId);
          try {
            localStorage.setItem(ACTIVE_CONVERSATION_KEY, data.conversationId);
          } catch {
            // Ignore storage quota errors
          }
        }

        const userMsg = {
          id: crypto.randomUUID(),
          role: 'user',
          content: data.transcript,
          timestamp: formatTimestamp(data.timestamp),
        };
        const assistantMsg = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: data.reply,
          toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
          timestamp: formatTimestamp(data.timestamp),
        };

        setMessages((prev) => [...prev, userMsg, assistantMsg]);
        if (data.latency) {
          setLastVoiceLatency(data.latency);
        }
        replyToSpeak = data.reply || '';
        shouldFollowUp = Boolean(data.expectsFollowUp) && !settings.privacyMode;
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Voice conversation failed.');
        }
      } finally {
        requestAbortRef.current = null;
        inFlightRef.current = false;
        setIsLoading(false);
      }

      if (replyToSpeak) {
        await speech.speak(replyToSpeak);
      }
      if (shouldFollowUp) {
        voiceRef.current?.startRecording();
      }
    },
    [conversationId, settings.privacyMode, settings.userName, speech]
  );

  const voice = useVoiceRecorder({
    onAudioCaptured: handleVoiceAudio,
  });
  const voiceRef = useRef(null);
  voiceRef.current = voice;

  const refreshHistory = useCallback((convId) => {
    fetchConversationHistory(convId).then((history) => {
      if (!history || !Array.isArray(history.messages)) return;
      setMessages(
        history.messages.map((m) => ({
          id: String(m.id ?? crypto.randomUUID()),
          role: m.role,
          content: m.content,
          toolsUsed: Array.isArray(m.toolsUsed) ? m.toolsUsed : [],
          timestamp: formatTimestamp(m.timestamp),
        }))
      );
    });
  }, []);

  useEffect(() => {
    refreshHistory(conversationId);
  }, [conversationId, refreshHistory]);

  useEffect(() => {
    if (!isElectron) return undefined;
    window.assistantDesktop.setMainRecording?.(voice.isRecording);
  }, [isElectron, voice.isRecording]);

  useEffect(() => {
    if (!isElectron) return undefined;
    window.assistantDesktop.getAppInfo?.().then((info) => {
      if (info?.conversationId && info.conversationId !== conversationId) {
        setConversationId(info.conversationId);
      }
    });
    const unsubConv = window.assistantDesktop.onConversationUpdated?.((updatedId) => {
      if (updatedId && updatedId !== conversationId) {
        setConversationId(updatedId);
      } else {
        refreshHistory(updatedId || conversationId);
      }
    });
    return () => {
      unsubConv?.();
    };
  }, [isElectron, conversationId, refreshHistory]);

  // Push-to-Talk (hold Space outside text inputs) + interruption
  useEffect(() => {
    const isEditableTarget = (target) => {
      const tag = target?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (e.code !== 'Space' || e.repeat || memoryOpen || settingsOpen) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      if (!pttActiveRef.current && !voice.isRecording && !voice.isTranscribing && !isLoading) {
        pttActiveRef.current = true;
        speech.stop();
        voice.startRecording();
      }
    };

    const onKeyUp = (e) => {
      if (e.code !== 'Space') return;
      if (pttActiveRef.current) {
        e.preventDefault();
        pttActiveRef.current = false;
        voice.stopRecording();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isLoading, memoryOpen, settingsOpen, speech, voice]);

  const handleSend = async (text) => {
    const cleanText = text.trim();
    if (!cleanText || isLoading || inFlightRef.current) return;

    speech.stop();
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

    const controller = new AbortController();
    requestAbortRef.current = controller;

    try {
      const data = await sendChatMessage({
        message: cleanText,
        conversationId,
        userName: settings.userName,
        signal: controller.signal,
      });

      if (data.conversationId && data.conversationId !== conversationId) {
        setConversationId(data.conversationId);
        try {
          localStorage.setItem(ACTIVE_CONVERSATION_KEY, data.conversationId);
        } catch {
          // Ignore storage quota errors
        }
      }

      const assistantMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.reply,
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
        timestamp: formatTimestamp(data.timestamp),
      };

      setMessages((prev) => [...prev, assistantMessage]);
      speech.speak(data.reply);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Unable to reach the assistant backend.');
      }
    } finally {
      requestAbortRef.current = null;
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    if (isLoading || inFlightRef.current) return;
    speech.stop();
    resetConversation(conversationId);
    const nextId = crypto.randomUUID();
    try {
      localStorage.setItem(ACTIVE_CONVERSATION_KEY, nextId);
    } catch {
      // Ignore storage quota errors
    }
    if (isElectron) {
      window.assistantDesktop.setConversationId?.(nextId);
    }
    setConversationId(nextId);
    setMessages([]);
    setLastVoiceLatency(null);
    setError(null);
    setInput('');
  };

  const handleClearAllHistory = async () => {
    speech.stop();
    await clearAllConversations();
    const nextId = crypto.randomUUID();
    try {
      localStorage.setItem(ACTIVE_CONVERSATION_KEY, nextId);
    } catch {
      // Ignore storage quota errors
    }
    if (isElectron) {
      window.assistantDesktop.setConversationId?.(nextId);
    }
    setConversationId(nextId);
    setMessages([]);
    setLastVoiceLatency(null);
    setError(null);
  };

  const status = error ? 'error' : isLoading ? 'loading' : 'ready';

  return (
    <div className="mx-auto flex h-screen max-w-[960px] flex-col bg-[#0b0e14]">
      <ChatHeader
        status={status}
        hasMessages={messages.length > 0}
        onReset={handleReset}
        onOpenMemory={() => setMemoryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        isSpeaking={speech.isSpeaking}
        isMuted={speech.isMuted}
        onToggleMute={speech.toggleMute}
        onStopSpeaking={speech.stop}
        isElectron={isElectron}
        privacyMode={settings.privacyMode}
        wakeMicActive={settings.wakeWordEnabled && !settings.privacyMode}
        onTogglePrivacy={() => {
          updateSettings({ privacyMode: !settings.privacyMode });
        }}
      />
      <MessageList
        messages={messages}
        isLoading={isLoading}
        error={error}
        onDismissError={() => setError(null)}
        onSelectPrompt={handleSend}
        onSpeakMessage={(text) => speech.speak(text, { force: true })}
      />
      <ChatInput
        value={input}
        onChange={setInput}
        onSend={handleSend}
        isLoading={isLoading}
        isRecording={voice.isRecording}
        isTranscribing={voice.isTranscribing}
        recordingSeconds={voice.recordingSeconds}
        micError={voice.micError}
        lastVoiceLatency={lastVoiceLatency}
        onStartRecording={() => {
          speech.stop();
          voice.startRecording();
        }}
        onStopRecording={voice.stopRecording}
      />
      <MemoryDrawer isOpen={memoryOpen} onClose={() => setMemoryOpen(false)} />
      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        availableVoices={speech.availableVoices}
        onPreviewVoice={(opts) => speech.previewVoice(opts)}
        isElectron={isElectron}
        onClearHistory={handleClearAllHistory}
      />
    </div>
  );
}
