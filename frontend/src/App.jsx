import { useCallback, useEffect, useRef, useState } from 'react';
import ChatHeader from './components/ChatHeader.jsx';
import FloatingNavPill from './components/FloatingNavPill.jsx';
import ConversationHistoryBar from './components/ConversationHistoryBar.jsx';
import MessageList from './components/MessageList.jsx';
import ChatInput from './components/ChatInput.jsx';
import TalkView from './components/TalkView.jsx';
import RemindersView from './components/RemindersView.jsx';
import InterviewView from './components/InterviewView.jsx';
import MemoryDrawer from './components/MemoryDrawer.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import {
  clearAllConversations,
  converseVoice,
  fetchConversationHistory,
  fetchConversations,
  sendChatMessage,
} from './services/api.js';
import { useVoiceRecorder } from './hooks/useVoiceRecorder.js';
import { useSpeechPlayer } from './hooks/useSpeechPlayer.js';
import { useAppSettings } from './hooks/useAppSettings.js';

const CHAT_CONVERSATION_KEY = 'quixi.chatConversationId.v1';
const VOICE_CONVERSATION_KEY = 'quixi.voiceConversationId.v1';

function getOrCreateStorageId(storageKey) {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return saved;
    const fresh = crypto.randomUUID();
    localStorage.setItem(storageKey, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function saveStorageId(storageKey, id) {
  try {
    localStorage.setItem(storageKey, id);
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimestamp(isoOrDate = new Date()) {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function mapHistoryMessages(history) {
  if (!history || !Array.isArray(history.messages)) return [];
  return history.messages.map((m) => ({
    id: String(m.id ?? crypto.randomUUID()),
    role: m.role,
    content: m.content,
    toolsUsed: Array.isArray(m.toolsUsed) ? m.toolsUsed : [],
    timestamp: formatTimestamp(m.timestamp),
  }));
}

export default function App() {
  const [activeSection, setActiveSection] = useState('talk');

  const [chatConversationId, setChatConversationId] = useState(() =>
    getOrCreateStorageId(CHAT_CONVERSATION_KEY)
  );
  const [voiceConversationId, setVoiceConversationId] = useState(() =>
    getOrCreateStorageId(VOICE_CONVERSATION_KEY)
  );

  const [chatMessages, setChatMessages] = useState([]);
  const [voiceMessages, setVoiceMessages] = useState([]);
  const [chatHistoryList, setChatHistoryList] = useState([]);
  const [voiceHistoryList, setVoiceHistoryList] = useState([]);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const [voiceHistoryOpen, setVoiceHistoryOpen] = useState(false);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastVoiceLatency, setLastVoiceLatency] = useState(null);
  const [voiceLevel, setVoiceLevel] = useState(0);

  const { isElectron, settings, updateSettings } = useAppSettings();
  const inFlightRef = useRef(false);
  const requestAbortRef = useRef(null);
  const pttActiveRef = useRef(false);
  const speech = useSpeechPlayer(settings, updateSettings);

  const refreshChannelLists = useCallback(async () => {
    const [chats, voices] = await Promise.all([
      fetchConversations({ limit: 30, channel: 'chat' }),
      fetchConversations({ limit: 30, channel: 'voice' }),
    ]);
    setChatHistoryList(chats);
    setVoiceHistoryList(voices);
  }, []);

  const refreshChatMessages = useCallback((convId) => {
    fetchConversationHistory(convId).then((history) => {
      setChatMessages(mapHistoryMessages(history));
    });
  }, []);

  const refreshVoiceMessages = useCallback((convId) => {
    fetchConversationHistory(convId).then((history) => {
      setVoiceMessages(mapHistoryMessages(history));
    });
  }, []);

  useEffect(() => {
    refreshChatMessages(chatConversationId);
  }, [chatConversationId, refreshChatMessages]);

  useEffect(() => {
    refreshVoiceMessages(voiceConversationId);
  }, [voiceConversationId, refreshVoiceMessages]);

  useEffect(() => {
    refreshChannelLists();
  }, [refreshChannelLists]);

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
          conversationId: voiceConversationId,
          userName: settings.userName,
          signal: controller.signal,
        });

        if (data.conversationId && data.conversationId !== voiceConversationId) {
          setVoiceConversationId(data.conversationId);
          saveStorageId(VOICE_CONVERSATION_KEY, data.conversationId);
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

        setVoiceMessages((prev) => [...prev, userMsg, assistantMsg]);
        if (data.latency) {
          setLastVoiceLatency(data.latency);
        }
        refreshChannelLists();
        if (typeof data?.clientAction?.privacyMode === 'boolean') {
          updateSettings({ privacyMode: data.clientAction.privacyMode });
        }
        if (data?.clientAction?.navigateSection) {
          setActiveSection(data.clientAction.navigateSection);
        }
        replyToSpeak = data.reply || '';
        shouldFollowUp =
          Boolean(data.expectsFollowUp) &&
          !settings.privacyMode &&
          !data?.clientAction?.privacyMode;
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
    [refreshChannelLists, settings.privacyMode, settings.userName, speech, voiceConversationId]
  );

  const handleSendRef = useRef(null);

  const handleChatTranscript = useCallback(
    (transcript) => {
      const clean = String(transcript || '').trim();
      if (!clean) return;
      if (settings.autoSendChatVoice) {
        handleSendRef.current?.(clean);
      } else {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      }
    },
    [settings.autoSendChatVoice]
  );

  const voice = useVoiceRecorder({
    onAudioCaptured: activeSection === 'talk' ? handleVoiceAudio : undefined,
    onTranscript: activeSection === 'chat' ? handleChatTranscript : undefined,
    onLevel: setVoiceLevel,
  });
  const voiceRef = useRef(null);
  voiceRef.current = voice;

  useEffect(() => {
    if (!voice.isRecording) {
      setVoiceLevel(0);
    }
  }, [voice.isRecording]);

  useEffect(() => {
    if (!isElectron) return undefined;
    window.assistantDesktop.setMainRecording?.(voice.isRecording);
  }, [isElectron, voice.isRecording]);

  useEffect(() => {
    if (!isElectron) return undefined;
    window.assistantDesktop.getAppInfo?.().then((info) => {
      if (info?.conversationId && info.conversationId !== voiceConversationId) {
        setVoiceConversationId(info.conversationId);
        saveStorageId(VOICE_CONVERSATION_KEY, info.conversationId);
      }
    });
    const unsubConv = window.assistantDesktop.onConversationUpdated?.((updatedId) => {
      if (updatedId && updatedId !== voiceConversationId) {
        setVoiceConversationId(updatedId);
        saveStorageId(VOICE_CONVERSATION_KEY, updatedId);
      } else {
        refreshVoiceMessages(updatedId || voiceConversationId);
      }
      refreshChannelLists();
    });
    const unsubNav = window.assistantDesktop.onNavigateSection?.((section) => {
      if (typeof section === 'string' && section.trim()) {
        setActiveSection(section.trim());
      }
    });
    return () => {
      unsubConv?.();
      unsubNav?.();
    };
  }, [isElectron, refreshChannelLists, refreshVoiceMessages, voiceConversationId]);

  useEffect(() => {
    const isEditableTarget = (target) => {
      const tag = target?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (e.code !== 'Space' || e.repeat || activeSection === 'memory' || activeSection === 'settings') return;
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
  }, [activeSection, isLoading, speech, voice]);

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

    setChatMessages((prev) => [...prev, userMessage]);
    setInput('');
    setError(null);
    setIsLoading(true);

    const controller = new AbortController();
    requestAbortRef.current = controller;

    try {
      const data = await sendChatMessage({
        message: cleanText,
        conversationId: chatConversationId,
        userName: settings.userName,
        signal: controller.signal,
      });

      if (data.conversationId && data.conversationId !== chatConversationId) {
        setChatConversationId(data.conversationId);
        saveStorageId(CHAT_CONVERSATION_KEY, data.conversationId);
      }

      const assistantMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.reply,
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
        timestamp: formatTimestamp(data.timestamp),
      };

      setChatMessages((prev) => [...prev, assistantMessage]);
      if (typeof data?.clientAction?.privacyMode === 'boolean') {
        updateSettings({ privacyMode: data.clientAction.privacyMode });
      }
      refreshChannelLists();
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
  handleSendRef.current = handleSend;

  const handleNewChat = () => {
    if (isLoading || inFlightRef.current) return;
    speech.stop();
    const nextId = crypto.randomUUID();
    saveStorageId(CHAT_CONVERSATION_KEY, nextId);
    setChatConversationId(nextId);
    setChatMessages([]);
    setChatHistoryOpen(false);
    setError(null);
    setInput('');
  };

  const handleNewVoiceSession = () => {
    if (isLoading || inFlightRef.current) return;
    speech.stop();
    const nextId = crypto.randomUUID();
    saveStorageId(VOICE_CONVERSATION_KEY, nextId);
    if (isElectron) {
      window.assistantDesktop.setConversationId?.(nextId);
    }
    setVoiceConversationId(nextId);
    setVoiceMessages([]);
    setVoiceHistoryOpen(false);
    setLastVoiceLatency(null);
    setError(null);
  };

  const handleClearAllHistory = async () => {
    speech.stop();
    await clearAllConversations();
    const nextChatId = crypto.randomUUID();
    const nextVoiceId = crypto.randomUUID();
    saveStorageId(CHAT_CONVERSATION_KEY, nextChatId);
    saveStorageId(VOICE_CONVERSATION_KEY, nextVoiceId);
    if (isElectron) {
      window.assistantDesktop.setConversationId?.(nextVoiceId);
    }
    setChatConversationId(nextChatId);
    setVoiceConversationId(nextVoiceId);
    setChatMessages([]);
    setVoiceMessages([]);
    setChatHistoryList([]);
    setVoiceHistoryList([]);
    setLastVoiceLatency(null);
    setError(null);
  };

  const status = error ? 'error' : isLoading ? 'loading' : 'ready';

  return (
    <div className="mx-auto flex h-screen max-w-[960px] flex-col bg-[#080708]">
      <ChatHeader
        activeSection={activeSection}
        isSpeaking={speech.isSpeaking}
        onStopSpeaking={speech.stop}
        isElectron={isElectron}
        privacyMode={settings.privacyMode}
        onTogglePrivacy={() => {
          updateSettings({ privacyMode: !settings.privacyMode });
        }}
        onNewChat={handleNewChat}
        onToggleHistory={() => {
          if (activeSection === 'talk') {
            setVoiceHistoryOpen((prev) => !prev);
          } else {
            setChatHistoryOpen((prev) => !prev);
          }
        }}
        historyCount={
          activeSection === 'talk' ? voiceHistoryList.length : chatHistoryList.length
        }
      />

      {activeSection === 'talk' && (
        <TalkView
          messages={voiceMessages}
          isLoading={isLoading}
          error={error}
          onDismissError={() => setError(null)}
          onSpeakMessage={(text) => speech.speak(text, { force: true })}
          conversations={voiceHistoryList}
          activeConversationId={voiceConversationId}
          historyOpen={voiceHistoryOpen}
          onToggleHistory={() => setVoiceHistoryOpen((prev) => !prev)}
          onSelectConversation={(id) => {
            setVoiceConversationId(id);
            saveStorageId(VOICE_CONVERSATION_KEY, id);
            setVoiceHistoryOpen(false);
          }}
          isRecording={voice.isRecording}
          isTranscribing={voice.isTranscribing}
          isSpeaking={speech.isSpeaking}
          voiceLevel={voiceLevel}
          recordingSeconds={voice.recordingSeconds}
          micError={voice.micError}
          lastVoiceLatency={lastVoiceLatency}
          onStartRecording={() => {
            speech.stop();
            voice.startRecording();
          }}
          onStopRecording={voice.stopRecording}
        />
      )}

      {activeSection === 'chat' && (
        <>
          <div className="border-b border-[#2d1b21] px-5 py-4">
            <h2 className="m-0 text-base font-semibold text-[#f5eded]">Chat</h2>
            <p className="m-0 mt-0.5 text-xs text-[#b89ea4]">
              Text conversations with Quixi
            </p>
          </div>
          <ConversationHistoryBar
            historyLabel="Chat History"
            modalOnly
            conversations={chatHistoryList}
            activeId={chatConversationId}
            historyOpen={chatHistoryOpen}
            onToggleHistory={() => setChatHistoryOpen((prev) => !prev)}
            onSelectConversation={(id) => {
              setChatConversationId(id);
              saveStorageId(CHAT_CONVERSATION_KEY, id);
              setChatHistoryOpen(false);
            }}
          />
          <MessageList
            messages={chatMessages}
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
        </>
      )}

      {activeSection === 'reminders' && <RemindersView />}

      {activeSection === 'interview' && (
        <InterviewView
          onSpeakText={(text) => speech.speak(text, { force: true })}
          onStopSpeaking={() => speech.stop()}
          isSpeaking={speech.isSpeaking}
        />
      )}

      {activeSection === 'memory' && (
        <MemoryDrawer
          isOpen
          inline
          onClose={() => setActiveSection('chat')}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsDrawer
          isOpen
          inline
          onClose={() => setActiveSection('chat')}
          settings={settings}
          onUpdateSettings={updateSettings}
          availableVoices={speech.availableVoices}
          onPreviewVoice={(voiceOrConfig, maybeConfig) => {
            const overrideConfig =
              typeof voiceOrConfig === 'object' && voiceOrConfig !== null
                ? voiceOrConfig
                : { ...(maybeConfig || {}), voiceName: voiceOrConfig };
            return speech.speak('Hi Boss! How are you doing?', {
              force: true,
              overrideConfig,
            });
          }}
          onClearHistory={handleClearAllHistory}
          isElectron={isElectron}
        />
      )}

      <FloatingNavPill
        activeSection={activeSection}
        onSelectSection={(sec) => setActiveSection(sec)}
      />
    </div>
  );
}
