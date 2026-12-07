import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeSpeech } from '../services/api.js';

const MUTE_STORAGE_KEY = 'aiassistant:ttsMuted';
const VOICE_CONFIG_KEY = 'aiassistant:ttsConfig';

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadVoiceConfig() {
  try {
    const raw = localStorage.getItem(VOICE_CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage error
  }
  return { voice: '', rate: 0, volume: 100 };
}

function splitSpeechChunks(text, maxChunkChars = 450) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~|>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  const chunks = [];
  let current = '';

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (current && current.length + 1 + trimmed.length > maxChunkChars) {
      chunks.push(current);
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function useSpeechPlayer() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(() => loadMuted());
  const [voiceConfig, setVoiceConfig] = useState(() => loadVoiceConfig());
  const [ttsError, setTtsError] = useState(null);

  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const abortRef = useRef(null);
  const sessionIdRef = useRef(0);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => stop, [stop]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      if (next) {
        stop();
      }
      return next;
    });
  }, [stop]);

  const updateVoiceConfig = useCallback((patch) => {
    setVoiceConfig((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(VOICE_CONFIG_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const speak = useCallback(
    async (text, { force = false } = {}) => {
      if (!force && isMuted) return;

      const chunks = splitSpeechChunks(text);
      if (chunks.length === 0) return;

      // Prevent overlapping playback by stopping any active session first
      stop();
      const mySession = sessionIdRef.current;
      setTtsError(null);
      setIsSpeaking(true);

      try {
        for (const chunk of chunks) {
          if (sessionIdRef.current !== mySession) break;

          const controller = new AbortController();
          abortRef.current = controller;

          const blob = await synthesizeSpeech({
            text: chunk,
            voice: voiceConfig.voice,
            rate: voiceConfig.rate,
            volume: voiceConfig.volume,
            signal: controller.signal,
          });

          if (sessionIdRef.current !== mySession) break;

          const url = URL.createObjectURL(blob);
          objectUrlRef.current = url;

          await new Promise((resolve, reject) => {
            const audio = new Audio(url);
            audioRef.current = audio;

            audio.onended = () => resolve();
            audio.onerror = () => reject(new Error('Audio playback failed.'));
            audio.play().catch(reject);
          });

          if (objectUrlRef.current === url) {
            URL.revokeObjectURL(url);
            objectUrlRef.current = null;
          }
          audioRef.current = null;
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && sessionIdRef.current === mySession) {
          setTtsError(err?.message || 'Unable to play speech.');
        }
      } finally {
        if (sessionIdRef.current === mySession) {
          setIsSpeaking(false);
          abortRef.current = null;
        }
      }
    },
    [isMuted, stop, voiceConfig]
  );

  return {
    isSpeaking,
    isMuted,
    voiceConfig,
    ttsError,
    speak,
    stop,
    toggleMute,
    updateVoiceConfig,
  };
}
