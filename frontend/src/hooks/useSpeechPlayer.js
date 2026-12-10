import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchTtsVoices, getTtsStreamUrl, synthesizeSpeech } from '../services/api.js';

function splitSpeechChunks(text, maxChunkChars = 450) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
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

function mapRateToWebSpeech(rate = 1) {
  // Windows Speech rate (-10..10) -> Web Speech rate (0.5..2.0)
  const clamped = Math.max(-10, Math.min(10, Number(rate) || 0));
  if (clamped >= 0) return Number((1 + (clamped / 10) * 1.0).toFixed(2));
  return Number((1 + (clamped / 10) * 0.5).toFixed(2));
}

export function useSpeechPlayer(settings = {}, onUpdateSettings) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsError, setTtsError] = useState(null);
  const [availableVoices, setAvailableVoices] = useState([]);

  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const abortRef = useRef(null);
  const sessionIdRef = useRef(0);

  const spokenEnabled = settings.spokenResponsesEnabled !== false;
  const autoPlayback = settings.autoSpeechPlayback !== false;
  const isMuted = !spokenEnabled;

  // Load both Windows Speech voices and browser Web Speech voices
  useEffect(() => {
    let active = true;

    async function loadVoices() {
      const serverVoices = await fetchTtsVoices();
      const webVoices =
        typeof window !== 'undefined' && window.speechSynthesis
          ? window.speechSynthesis.getVoices() || []
          : [];

      const byName = new Map();
      for (const v of serverVoices) {
        if (!v?.name) continue;
        byName.set(v.name, {
          name: v.name,
          lang: v.culture || 'en-US',
          source: v.name.endsWith('Neural')
            ? 'edge'
            : String(v.culture || '').startsWith('Kokoro')
              ? 'kokoro'
              : 'windows',
        });
      }
      for (const wv of webVoices) {
        if (!wv?.name || byName.has(wv.name)) continue;
        byName.set(wv.name, {
          name: wv.name,
          lang: wv.lang || 'en-US',
          source: 'web',
        });
      }

      if (active) {
        setAvailableVoices(Array.from(byName.values()));
      }
    }

    loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = () => loadVoices();
    }
    return () => {
      active = false;
    };
  }, []);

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
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => stop, [stop]);

  const toggleMute = useCallback(() => {
    const nextEnabled = !spokenEnabled;
    if (!nextEnabled) {
      stop();
    }
    onUpdateSettings?.({ spokenResponsesEnabled: nextEnabled });
  }, [onUpdateSettings, spokenEnabled, stop]);

  const speakWithWebSpeech = useCallback((text, { voiceName, rate, pitch, volume }) => {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        reject(new Error('Web Speech synthesis is unavailable.'));
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices() || [];
      if (voiceName) {
        const match = voices.find((v) => v.name === voiceName);
        if (match) utterance.voice = match;
      }
      utterance.rate = mapRateToWebSpeech(rate);
      utterance.pitch = Math.max(0.5, Math.min(2.0, Number(pitch ?? 1.0)));
      utterance.volume = Math.max(0, Math.min(1, Number(volume ?? 100) / 100));
      utterance.onend = () => resolve();
      utterance.onerror = () => reject(new Error('Speech playback failed.'));
      window.speechSynthesis.speak(utterance);
    });
  }, []);

  const speak = useCallback(
    async (text, { force = false, overrideConfig = null } = {}) => {
      if (!force && (!spokenEnabled || !autoPlayback)) return;

      const chunks = splitSpeechChunks(text, 450, settings.userName || 'Boss');
      if (chunks.length === 0) return;

      const voiceName = overrideConfig?.voiceName ?? settings.voiceName ?? '';
      const rate = Number(overrideConfig?.speechRate ?? settings.speechRate ?? 1);
      const pitch = Number(overrideConfig?.speechPitch ?? settings.speechPitch ?? 1.0);
      const volume = Number(overrideConfig?.speechVolume ?? settings.speechVolume ?? 100);

      const selectedMeta = availableVoices.find((v) => v.name === voiceName);
      const useWebSpeech = selectedMeta?.source === 'web';

      stop();
      const mySession = sessionIdRef.current;
      setTtsError(null);
      setIsSpeaking(true);

      try {
        for (const chunk of chunks) {
          if (sessionIdRef.current !== mySession) break;

          if (useWebSpeech) {
            try {
              await speakWithWebSpeech(chunk, { voiceName, rate, pitch, volume });
              continue;
            } catch {
              // Fall back gracefully to Windows Speech API if Web Speech fails or voice is unsupported
            }
          }

          if (chunk.length <= 1500) {
            const streamUrl = getTtsStreamUrl({
              text: chunk,
              voice: voiceName,
              rate,
              volume,
            });
            await new Promise((resolve, reject) => {
              const audio = new Audio(streamUrl);
              audioRef.current = audio;
              audio.onended = () => resolve();
              audio.onerror = () => reject(new Error('Audio playback failed.'));
              audio.play().catch(reject);
            });
            audioRef.current = null;
            continue;
          }

          const controller = new AbortController();
          abortRef.current = controller;

          const blob = await synthesizeSpeech({
            text: chunk,
            voice: voiceName,
            rate,
            volume,
            userName: settings.userName || 'Boss',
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
    [
      autoPlayback,
      availableVoices,
      settings.speechPitch,
      settings.speechRate,
      settings.speechVolume,
      settings.voiceName,
      speakWithWebSpeech,
      spokenEnabled,
      stop,
    ]
  );

  const previewVoice = useCallback(
    async (overrideConfig = {}) => {
      const targetVoice = overrideConfig.voiceName ?? settings.voiceName ?? '';
      const meta = availableVoices.find((v) => v.name === targetVoice);
      if (meta?.source === 'kokoro') {
        await speak('Hi Boss! How are you doing?', {
          force: true,
          overrideConfig: { ...overrideConfig, speechRate: 1, speechVolume: 100 },
        });
        return;
      }
      const name = overrideConfig.userName || settings.userName || 'Boss';
      await speak(`Hi ${name}, this is Quixi. Ready when you are.`, {
        force: true,
        overrideConfig,
      });
    },
    [availableVoices, settings.userName, settings.voiceName, speak]
  );

  return {
    isSpeaking,
    isMuted,
    ttsError,
    availableVoices,
    speak,
    previewVoice,
    stop,
    toggleMute,
  };
}
