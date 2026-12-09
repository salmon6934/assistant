import { useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../services/api.js';

const WAKE_WORD_RE = /\b(?:hey|hi|ok|okay|o\.?k\.?)[,\s]+(?:quixi|quixy|quixey|quickie|quicksy|quick\s*see|quick\s*c|quick\s*say|quixie|kwiksy|kicksy|creeksy|galaxy|pixie|dixie|dixy|fixie|fixes|fix\s*it)\b[,:\s]*/i;
const SPEECH_RMS_THRESHOLD = 0.018;
const POLL_INTERVAL_MS = 100;
const SILENCE_END_MS = 700;
const MAX_CLIP_MS = 3500;

function computeRms(analyser, buffer) {
  analyser.getByteTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = (buffer[i] - 128) / 128;
    sum += sample * sample;
  }
  return Math.sqrt(sum / buffer.length);
}

export function extractCommandAfterWakeWord(transcript = '') {
  const match = WAKE_WORD_RE.exec(transcript);
  if (!match) return null;
  const after = transcript.slice(match.index + match[0].length).trim();
  return after;
}

export function useWakeWord({ enabled = false, paused = false, onWakeDetected } = {}) {
  const [micActive, setMicActive] = useState(false);
  const [wakeError, setWakeError] = useState(null);
  const onWakeRef = useRef(onWakeDetected);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onWakeRef.current = onWakeDetected;
  }, [onWakeDetected]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (!enabled) {
      setMicActive(false);
      return undefined;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return undefined;
    }

    let cancelled = false;
    let stream = null;
    let audioCtx = null;
    let pollTimer = null;
    let recorder = null;
    let chunks = [];
    let capturing = false;
    let checking = false;
    let captureStartMs = 0;
    let lastSpeechMs = 0;

    function stopClipRecorder() {
      if (recorder && recorder.state === 'recording') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors
        }
      }
      capturing = false;
    }

    async function startListener() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContextCtor();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const timeData = new Uint8Array(analyser.fftSize);
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';

        setMicActive(true);
        setWakeError(null);

        pollTimer = setInterval(() => {
          if (cancelled || pausedRef.current || checking) {
            if (capturing && pausedRef.current) {
              stopClipRecorder();
            }
            return;
          }

          const rms = computeRms(analyser, timeData);
          const now = Date.now();

          if (!capturing) {
            if (rms >= SPEECH_RMS_THRESHOLD) {
              capturing = true;
              captureStartMs = now;
              lastSpeechMs = now;
              chunks = [];

              recorder = mimeType
                ? new MediaRecorder(stream, { mimeType })
                : new MediaRecorder(stream);

              recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                  chunks.push(event.data);
                }
              };

              recorder.onstop = async () => {
                const recordedType = recorder?.mimeType || 'audio/webm';
                const blob = new Blob(chunks, { type: recordedType });
                chunks = [];
                capturing = false;

                if (cancelled || pausedRef.current || blob.size < 1000) {
                  return;
                }

                checking = true;
                try {
                  const res = await transcribeAudio(blob, { model: 'tiny.en' });
                  const text = (res?.text || '').trim();
                  const trailingCommand = extractCommandAfterWakeWord(text);
                  if (trailingCommand !== null && !cancelled && !pausedRef.current) {
                    onWakeRef.current?.(trailingCommand, text);
                  }
                } catch {
                  // Ignore transient transcription errors during background wake listening
                } finally {
                  checking = false;
                }
              };

              recorder.start();
            }
            return;
          }

          if (rms >= SPEECH_RMS_THRESHOLD) {
            lastSpeechMs = now;
          }

          const silentTooLong = now - lastSpeechMs >= SILENCE_END_MS;
          const hitMaxDuration = now - captureStartMs >= MAX_CLIP_MS;
          if (silentTooLong || hitMaxDuration) {
            stopClipRecorder();
          }
        }, POLL_INTERVAL_MS);
      } catch (err) {
        if (!cancelled) {
          setMicActive(false);
          setWakeError(err?.message || 'Wake-word microphone unavailable.');
        }
      }
    }

    startListener();

    return () => {
      cancelled = true;
      setMicActive(false);
      if (pollTimer) clearInterval(pollTimer);
      stopClipRecorder();
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [enabled]);

  return {
    micActive: enabled && micActive && !paused,
    wakeError,
  };
}
