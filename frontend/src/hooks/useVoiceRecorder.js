import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../services/api.js';

function mapMicrophoneError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Allow microphone access in browser settings.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is currently in use by another application.';
  }
  return err?.message || 'Unable to access the microphone.';
}

export function useVoiceRecorder({ onTranscript, onAudioCaptured, onLevel } = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micError, setMicError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const vadTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  const onAudioCapturedRef = useRef(onAudioCaptured);
  const onLevelRef = useRef(onLevel);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onAudioCapturedRef.current = onAudioCaptured;
    onLevelRef.current = onLevel;
  }, [onTranscript, onAudioCaptured, onLevel]);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (vadTimerRef.current) {
      clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => cleanupMedia, [cleanupMedia]);

  const startRecording = useCallback(
    async ({ autoStopOnSilence = false, silenceMs = 2000, maxDurationMs = 12000 } = {}) => {
      if (isRecording || isTranscribing) return;
      setMicError(null);

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setMicError('Microphone recording is not supported in this browser.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        chunksRef.current = [];

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';

        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const recordedType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];
        cleanupMedia();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (blob.size === 0) {
          setMicError('No audio was captured. Please try speaking again.');
          return;
        }

        if (typeof onAudioCapturedRef.current === 'function') {
          setIsTranscribing(true);
          try {
            await onAudioCapturedRef.current(blob);
          } catch (err) {
            if (err?.name !== 'AbortError') {
              setMicError(err?.message || 'Voice pipeline failed.');
            }
          } finally {
            setIsTranscribing(false);
          }
          return;
        }

        setIsTranscribing(true);
        try {
          const result = await transcribeAudio(blob);
          const text = (result?.text || '').trim();
          if (!text) {
            setMicError('No speech detected in the recording.');
          } else if (typeof onTranscriptRef.current === 'function') {
            onTranscriptRef.current(text, result);
          }
        } catch (err) {
          setMicError(err.message || 'Transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      if (autoStopOnSilence || typeof onLevelRef.current === 'function') {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioContextCtor) {
          const audioCtx = new AudioContextCtor();
          audioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const buf = new Uint8Array(analyser.fftSize);
          const startedAt = Date.now();
          let lastSpeechAt = startedAt;
          let heardSpeech = false;

          vadTimerRef.current = setInterval(() => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) {
              const s = (buf[i] - 128) / 128;
              sum += s * s;
            }
            const rms = Math.sqrt(sum / buf.length);
            const normalizedLevel = Math.min(1, rms * 8);
            onLevelRef.current?.(normalizedLevel);

            const now = Date.now();
            if (rms >= 0.025) {
              heardSpeech = true;
              lastSpeechAt = now;
            }

            if (autoStopOnSilence) {
              const silenceElapsed = now - lastSpeechAt;
              const totalElapsed = now - startedAt;
              const idleNoSpeech = !heardSpeech && totalElapsed >= Math.max(3500, silenceMs * 2);
              if ((heardSpeech && silenceElapsed >= silenceMs) || idleNoSpeech || totalElapsed >= maxDurationMs) {
                mediaRecorderRef.current.stop();
              }
            }
          }, 100);
        }
      }
    } catch (err) {
      cleanupMedia();
      setMicError(mapMicrophoneError(err));
    }
  }, [cleanupMedia, isRecording, isTranscribing]);

  const stopRecording = useCallback(() => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    mediaRecorderRef.current.stop();
  }, []);

  return {
    isRecording,
    isTranscribing,
    recordingSeconds,
    micError,
    clearMicError: () => setMicError(null),
    startRecording,
    stopRecording,
  };
}
