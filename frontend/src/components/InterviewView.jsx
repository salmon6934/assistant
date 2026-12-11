import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Flag,
  History,
  Mic,
  Pause,
  Play,
  Plus,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  createInterviewSession,
  deleteInterviewSession,
  fetchInterviewSession,
  fetchInterviewSessions,
  finishInterviewSession,
  parseInterviewResumeFile,
  submitInterviewAnswer,
} from '../services/api.js';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder.js';

const ROLE_PRESETS = [
  'Frontend Engineer',
  'Backend Engineer',
  'Full-Stack Engineer',
  'System Design',
  'Data / ML Engineer',
  'Product Manager',
];

const DIFFICULTIES = [
  { id: 'junior', label: 'Junior' },
  { id: 'mid', label: 'Mid-Level' },
  { id: 'senior', label: 'Senior' },
];

export default function InterviewView({ onSpeakText, onStopSpeaking, isSpeaking = false }) {
  const [sessions, setSessions] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [role, setRole] = useState('Full-Stack Engineer');
  const [difficulty, setDifficulty] = useState('mid');
  const [totalQuestions, setTotalQuestions] = useState(5);
  const [jobDescription, setJobDescription] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [resumeUploading, setResumeUploading] = useState(false);

  const [activeSession, setActiveSession] = useState(null);
  const [turns, setTurns] = useState([]);
  const [answerInput, setAnswerInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [voiceLoopActive, setVoiceLoopActive] = useState(true);

  const fileInputRef = useRef(null);
  const loopTokenRef = useRef(0);
  const submitAnswerRef = useRef(null);
  const voiceLoopActiveRef = useRef(voiceLoopActive);
  const activeSessionRef = useRef(activeSession);

  useEffect(() => {
    voiceLoopActiveRef.current = voiceLoopActive;
  }, [voiceLoopActive]);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  const voice = useVoiceRecorder({
    onTranscript: (text) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      setAnswerInput(clean);
      if (voiceLoopActiveRef.current && activeSessionRef.current?.status === 'in_progress') {
        void submitAnswerRef.current?.(clean);
      }
    },
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.assistantDesktop?.setMainRecording) return;
    const lockWake = Boolean(
      voice.isRecording ||
        voice.isTranscribing ||
        isSpeaking ||
        (activeSession?.status === 'in_progress' && voiceLoopActive)
    );
    window.assistantDesktop.setMainRecording(lockWake);
  }, [
    activeSession?.status,
    isSpeaking,
    voice.isRecording,
    voice.isTranscribing,
    voiceLoopActive,
  ]);

  useEffect(() => {
    return () => {
      loopTokenRef.current += 1;
      onStopSpeaking?.();
      window.assistantDesktop?.setMainRecording?.(false);
    };
  }, [onStopSpeaking]);

  const refreshSessions = useCallback(async () => {
    try {
      const list = await fetchInterviewSessions(30);
      setSessions(list);
    } catch {
      // Ignore background list errors
    }
  }, []);

  useEffect(() => {
    refreshSessions();
  }, [refreshSessions]);

  const runAgentTurnVoice = useCallback(
    async (textToSpeak, { listenAfter = true } = {}) => {
      if (!voiceLoopActiveRef.current || !textToSpeak) return;
      const myToken = ++loopTokenRef.current;
      try {
        await onSpeakText?.(textToSpeak);
      } catch {
        // Ignore TTS failure and still continue to user turn
      }
      if (loopTokenRef.current !== myToken || !voiceLoopActiveRef.current) return;
      if (listenAfter && activeSessionRef.current?.status === 'in_progress') {
        await voice.startRecording({
          autoStopOnSilence: true,
          silenceMs: 2500,
          maxDurationMs: 60000,
        });
      }
    },
    [onSpeakText, voice]
  );

  const handleResumeUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResumeUploading(true);
    setError(null);
    try {
      const extracted = await parseInterviewResumeFile(file);
      if (!extracted) {
        setError('Could not extract text from the selected resume file.');
      } else {
        setResumeText(extracted);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setResumeUploading(false);
    }
  };

  const handleStart = async (e) => {
    e.preventDefault();
    if ((!role.trim() && !jobDescription.trim()) || loading) return;
    setLoading(true);
    setError(null);
    setVoiceLoopActive(true);
    voiceLoopActiveRef.current = true;
    try {
      const data = await createInterviewSession({
        role: role.trim(),
        difficulty,
        jobDescription: jobDescription.trim(),
        resumeText: resumeText.trim(),
        totalQuestions,
      });
      setActiveSession(data.session);
      activeSessionRef.current = data.session;
      setTurns(data.turns || []);
      setAnswerInput('');
      refreshSessions();

      const firstQ = data.turns?.[0]?.question;
      if (firstQ) {
        void runAgentTurnVoice(firstQ, { listenAfter: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenSession = async (id) => {
    loopTokenRef.current += 1;
    onStopSpeaking?.();
    if (voice.isRecording) voice.stopRecording();
    setLoading(true);
    setError(null);
    try {
      const data = await fetchInterviewSession(id);
      setActiveSession(data.session);
      setTurns(data.turns || []);
      setAnswerInput('');
      setHistoryOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSession = async (id) => {
    try {
      await deleteInterviewSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSession?.id === id) {
        loopTokenRef.current += 1;
        onStopSpeaking?.();
        setActiveSession(null);
        setTurns([]);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const submitAnswerText = useCallback(
    async (textOverride) => {
      const session = activeSessionRef.current;
      const text = String(textOverride ?? answerInput).trim();
      if (!session || !text || loading) return;
      setLoading(true);
      setError(null);
      try {
        const data = await submitInterviewAnswer(session.id, text);
        setActiveSession(data.session);
        activeSessionRef.current = data.session;
        setTurns(data.turns || []);
        setAnswerInput('');
        refreshSessions();

        const nextPending = [...(data.turns || [])].reverse().find((t) => !t.answeredAt);
        if (nextPending?.question && data.session?.status === 'in_progress') {
          void runAgentTurnVoice(nextPending.question, { listenAfter: true });
        } else if (data.session?.status === 'completed' && data.session?.report) {
          const r = data.session.report;
          void runAgentTurnVoice(
            `Interview complete. Acceptance probability is ${r.acceptanceProbability ?? 0} percent. ${r.verdict}. ${r.summary}`,
            { listenAfter: false }
          );
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [answerInput, loading, refreshSessions, runAgentTurnVoice]
  );

  useEffect(() => {
    submitAnswerRef.current = submitAnswerText;
  }, [submitAnswerText]);

  const handleFinishEarly = async () => {
    if (!activeSession || loading) return;
    loopTokenRef.current += 1;
    onStopSpeaking?.();
    if (voice.isRecording) voice.stopRecording();
    setLoading(true);
    setError(null);
    try {
      const data = await finishInterviewSession(activeSession.id);
      setActiveSession(data.session);
      activeSessionRef.current = data.session;
      setTurns(data.turns || []);
      refreshSessions();
      if (data.session?.report && voiceLoopActiveRef.current) {
        const r = data.session.report;
        void runAgentTurnVoice(
          `Interview complete. Acceptance probability is ${r.acceptanceProbability ?? 0} percent. ${r.verdict}. ${r.summary}`,
          { listenAfter: false }
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceLoop = () => {
    const next = !voiceLoopActive;
    setVoiceLoopActive(next);
    voiceLoopActiveRef.current = next;
    if (!next) {
      loopTokenRef.current += 1;
      onStopSpeaking?.();
      if (voice.isRecording) voice.stopRecording();
    } else if (activeSession?.status === 'in_progress' && !loading && !voice.isRecording && !isSpeaking) {
      void voice.startRecording({
        autoStopOnSilence: true,
        silenceMs: 2500,
        maxDurationMs: 60000,
      });
    }
  };

  const pendingTurn = [...turns].reverse().find((t) => !t.answeredAt);
  const answeredTurns = turns.filter((t) => t.answeredAt);
  const report = activeSession?.report;

  const turnStatusLabel = isSpeaking
    ? 'Agent speaking...'
    : voice.isRecording
      ? `Your turn — listening (${voice.recordingSeconds}s)`
      : voice.isTranscribing
        ? 'Transcribing your answer...'
        : loading
          ? 'Evaluating & preparing next question...'
          : voiceLoopActive
            ? 'Voice loop active'
            : 'Voice loop paused';

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#080708] text-[#f5eded]">
      <div className="flex items-center justify-between border-b border-[#2d1b21] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Briefcase size={18} className="text-[#e05a68]" aria-hidden="true" />
          <div>
            <h2 className="m-0 text-base font-semibold text-[#f5eded]">Interview Mode</h2>
            <p className="m-0 mt-0.5 text-xs text-[#b89ea4]">
              Tailored to your job description &amp; resume with continuous turn-by-turn voice
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {activeSession && (
            <button
              type="button"
              onClick={() => {
                loopTokenRef.current += 1;
                onStopSpeaking?.();
                if (voice.isRecording) voice.stopRecording();
                setActiveSession(null);
                setTurns([]);
                setAnswerInput('');
                setError(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2d1b21] bg-[#140e10] px-3 py-1.5 text-xs font-medium text-[#f5eded] hover:border-[#d04050]"
            >
              <Plus size={13} aria-hidden="true" />
              <span>New Session</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2d1b21] bg-[#140e10] px-3 py-1.5 text-xs font-medium text-[#b89ea4] hover:border-[#d04050] hover:text-[#f5eded]"
          >
            <History size={13} aria-hidden="true" />
            <span>History ({sessions.length})</span>
          </button>
        </div>
      </div>

      {historyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="flex max-h-[75vh] w-full max-w-lg flex-col rounded-2xl border border-[#2d1b21] bg-[#080708] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2d1b21] px-4 py-3">
              <span className="text-sm font-semibold text-[#f5eded]">Interview History</span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-[#b89ea4] hover:bg-[#1d1317] hover:text-[#f5eded]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {sessions.length === 0 ? (
                <p className="p-3 text-xs text-[#84686f]">No interview sessions yet.</p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {sessions.map((s) => (
                    <li
                      key={s.id}
                      onClick={() => handleOpenSession(s.id)}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#2d1b21] bg-[#140e10] px-3.5 py-2.5 hover:border-[#d04050]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#f5eded]">
                          {s.role}{' '}
                          <span className="text-xs font-normal capitalize text-[#b89ea4]">
                            · {s.difficulty}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#84686f]">
                          {s.status === 'completed'
                            ? `Completed · Score ${s.overallScore ?? 0}/10`
                            : `In progress · Q${s.currentQuestionIndex}/${s.totalQuestions}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSession(s.id);
                        }}
                        className="cursor-pointer rounded p-1.5 text-[#84686f] hover:bg-red-500/15 hover:text-red-300"
                        aria-label={`Delete ${s.role} session`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 py-5 pb-24">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {!activeSession ? (
            <form
              onSubmit={handleStart}
              className="flex flex-col gap-4 rounded-2xl border border-[#2d1b21] bg-[#140e10] p-5"
            >
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b89ea4]">
                  Target Role
                </label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Full-Stack Engineer"
                  className="w-full rounded-xl border border-[#2d1b21] bg-[#080708] px-3.5 py-2 text-sm text-[#f5eded] outline-none focus:border-[#d04050]"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ROLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRole(preset)}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        role === preset
                          ? 'border-[#d04050] bg-[#c03040]/20 text-[#f5eded]'
                          : 'border-[#2d1b21] bg-[#080708] text-[#b89ea4] hover:border-[#472933]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b89ea4]">
                    Difficulty Level
                  </label>
                  <div className="flex gap-1.5">
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`flex-1 cursor-pointer rounded-xl border py-2 text-xs font-medium transition-colors ${
                          difficulty === d.id
                            ? 'border-[#d04050] bg-[#c03040]/20 text-[#f5eded]'
                            : 'border-[#2d1b21] bg-[#080708] text-[#b89ea4] hover:border-[#472933]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#b89ea4]">
                    Questions
                  </label>
                  <div className="flex gap-1.5">
                    {[3, 5, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setTotalQuestions(n)}
                        className={`flex-1 cursor-pointer rounded-xl border py-2 text-xs font-medium transition-colors ${
                          totalQuestions === n
                            ? 'border-[#d04050] bg-[#c03040]/20 text-[#f5eded]'
                            : 'border-[#2d1b21] bg-[#080708] text-[#b89ea4] hover:border-[#472933]'
                        }`}
                      >
                        {n} Qs
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b89ea4]">
                  Job Description
                </label>
                <textarea
                  rows={4}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the job description here..."
                  className="w-full resize-y rounded-xl border border-[#2d1b21] bg-[#080708] px-3.5 py-2.5 text-sm text-[#f5eded] outline-none focus:border-[#d04050]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#b89ea4]">Your Resume</label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md"
                    onChange={handleResumeUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={resumeUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2d1b21] bg-[#080708] px-2.5 py-1 text-[11px] font-medium text-[#e05a68] hover:border-[#d04050] disabled:opacity-50"
                  >
                    <Upload size={11} aria-hidden="true" />
                    <span>{resumeUploading ? 'Reading...' : 'Upload PDF / TXT'}</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  placeholder="Paste your resume text or upload a PDF/TXT file..."
                  className="w-full resize-y rounded-xl border border-[#2d1b21] bg-[#080708] px-3.5 py-2.5 text-sm text-[#f5eded] outline-none focus:border-[#d04050]"
                />
              </div>

              <button
                type="submit"
                disabled={(!role.trim() && !jobDescription.trim()) || loading}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#c03040] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#d04050] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Mic size={15} aria-hidden="true" />
                <span>
                  {loading ? 'Starting interview...' : 'Start Interview (Hands-Free Voice)'}
                </span>
              </button>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2d1b21] bg-[#140e10] px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#f5eded]">{activeSession.role}</span>
                  <span className="capitalize text-[#b89ea4]">· {activeSession.difficulty}</span>
                  {activeSession.status === 'in_progress' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        voice.isRecording
                          ? 'bg-[#c03040]/25 text-[#f08088]'
                          : isSpeaking
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-[#1d1317] text-[#b89ea4]'
                      }`}
                    >
                      {turnStatusLabel}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#b89ea4]">
                    Q{activeSession.currentQuestionIndex}/{activeSession.totalQuestions}
                  </span>
                  {activeSession.status === 'in_progress' && (
                    <>
                      <button
                        type="button"
                        onClick={toggleVoiceLoop}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2d1b21] bg-[#080708] px-2.5 py-1 text-[11px] text-[#f5eded] hover:border-[#d04050]"
                      >
                        {voiceLoopActive ? <Pause size={11} /> : <Play size={11} />}
                        <span>{voiceLoopActive ? 'Pause Voice' : 'Resume Voice'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFinishEarly}
                        disabled={loading}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2d1b21] bg-[#080708] px-2.5 py-1 text-[11px] text-[#e05a68] hover:border-[#d04050]"
                      >
                        <Flag size={11} aria-hidden="true" />
                        <span>End &amp; Report</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {report && (
                <div className="flex flex-col gap-3 rounded-2xl border border-[#d04050]/45 bg-[#140e10] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Award size={20} className="text-[#e05a68]" aria-hidden="true" />
                      <div>
                        <div className="text-sm font-semibold text-[#f5eded]">
                          Performance Report · {report.verdict}
                        </div>
                        <div className="text-xs text-[#b89ea4]">Session completed</div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#d04050]/40 bg-[#c03040]/15 px-3 py-1.5 text-base font-bold text-[#f5eded]">
                      {report.overallScore} / 10
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    <div className="rounded-xl border border-[#2d1b21] bg-[#080708] p-3 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-[#84686f]">
                        Resume Score
                      </div>
                      <div className="mt-1 text-base font-bold text-[#f5eded]">
                        {report.resumeScore ?? '—'}/10
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#2d1b21] bg-[#080708] p-3 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-[#84686f]">
                        Performance
                      </div>
                      <div className="mt-1 text-base font-bold text-[#f5eded]">
                        {report.interviewPerformance ?? report.overallScore}/10
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#2d1b21] bg-[#080708] p-3 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-[#84686f]">
                        Knowledge
                      </div>
                      <div className="mt-1 text-base font-bold text-[#f5eded]">
                        {report.knowledge ?? '—'}/10
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#2d1b21] bg-[#080708] p-3 text-center">
                      <div className="text-[10px] uppercase tracking-wider text-[#84686f]">
                        Speaking
                      </div>
                      <div className="mt-1 text-base font-bold text-[#f5eded]">
                        {report.speakingSkills ?? '—'}/10
                      </div>
                    </div>
                    <div className="col-span-2 rounded-xl border border-[#d04050]/50 bg-[#c03040]/15 p-3 text-center sm:col-span-1">
                      <div className="text-[10px] uppercase tracking-wider text-[#f08088]">
                        Acceptance
                      </div>
                      <div className="mt-1 text-base font-bold text-white">
                        {report.acceptanceProbability ?? 0}%
                      </div>
                    </div>
                  </div>

                  <p className="m-0 text-sm leading-relaxed text-[#f5eded]">{report.summary}</p>

                  {report.insights?.length > 0 && (
                    <div>
                      <div className="mb-1 text-xs font-semibold text-[#f08088]">Key Insights</div>
                      <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[#f5eded]">
                        {report.insights.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.strengths?.length > 0 && (
                    <div>
                      <div className="mb-1 text-xs font-semibold text-emerald-300">Strengths</div>
                      <ul className="m-0 list-disc space-y-0.5 pl-4 text-xs text-[#d6c2c7]">
                        {report.strengths.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.areasToImprove?.length > 0 && (
                    <div>
                      <div className="mb-1 text-xs font-semibold text-[#f08088]">
                        Areas to Improve
                      </div>
                      <ul className="m-0 list-disc space-y-0.5 pl-4 text-xs text-[#d6c2c7]">
                        {report.areasToImprove.map((a, idx) => (
                          <li key={idx}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.recommendedTopics?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {report.recommendedTopics.map((topic, idx) => (
                        <span
                          key={idx}
                          className="rounded-full border border-[#2d1b21] bg-[#080708] px-2.5 py-0.5 text-[11px] text-[#b89ea4]"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {pendingTurn && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitAnswerText();
                  }}
                  className="flex flex-col gap-3 rounded-2xl border border-[#2d1b21] bg-[#140e10] p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block rounded-md bg-[#c03040]/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#f08088]">
                        {pendingTurn.questionType === 'followup'
                          ? 'Adaptive Follow-Up'
                          : `Question ${pendingTurn.turnIndex}`}
                      </span>
                      <p className="m-0 mt-2 text-sm font-medium leading-relaxed text-[#f5eded]">
                        {pendingTurn.question}
                      </p>
                    </div>
                    {onSpeakText && (
                      <button
                        type="button"
                        onClick={() => onSpeakText(pendingTurn.question)}
                        className="shrink-0 cursor-pointer rounded-lg border border-[#2d1b21] bg-[#080708] p-2 text-[#b89ea4] hover:border-[#d04050] hover:text-[#f5eded]"
                        title="Replay question aloud"
                        aria-label="Replay question aloud"
                      >
                        <Volume2 size={14} />
                      </button>
                    )}
                  </div>

                  <textarea
                    rows={4}
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    placeholder={
                      voice.isRecording
                        ? 'Listening... speak your answer (auto-submits when you finish)'
                        : 'Speak or type your answer...'
                    }
                    className="w-full resize-y rounded-xl border border-[#2d1b21] bg-[#080708] px-3.5 py-2.5 text-sm text-[#f5eded] outline-none focus:border-[#d04050]"
                  />

                  {voice.micError && <p className="m-0 text-xs text-red-300">{voice.micError}</p>}

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (voice.isRecording) {
                          voice.stopRecording();
                        } else {
                          voice.startRecording({
                            autoStopOnSilence: true,
                            silenceMs: 2500,
                            maxDurationMs: 60000,
                          });
                        }
                      }}
                      disabled={voice.isTranscribing || loading}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        voice.isRecording
                          ? 'border-[#d04050] bg-[#c03040]/25 text-white'
                          : 'border-[#2d1b21] bg-[#080708] text-[#b89ea4] hover:border-[#d04050] hover:text-[#f5eded]'
                      }`}
                    >
                      {voice.isRecording ? <Square size={13} /> : <Mic size={13} />}
                      <span>
                        {voice.isTranscribing
                          ? 'Transcribing...'
                          : voice.isRecording
                            ? `Finish Speaking (${voice.recordingSeconds}s)`
                            : 'Speak Answer'}
                      </span>
                    </button>

                    <button
                      type="submit"
                      disabled={!answerInput.trim() || loading || voice.isRecording}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#c03040] px-4 py-2 text-xs font-medium text-white hover:bg-[#d04050] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Send size={13} aria-hidden="true" />
                      <span>{loading ? 'Evaluating...' : 'Submit Answer'}</span>
                    </button>
                  </div>
                </form>
              )}

              {answeredTurns.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#84686f]">
                    Evaluated Responses ({answeredTurns.length})
                  </div>
                  {[...answeredTurns].reverse().map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-[#2d1b21] bg-[#140e10] p-4"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#f08088]">
                          {t.questionType === 'followup'
                            ? `Q${t.turnIndex} Follow-up`
                            : `Question ${t.turnIndex}`}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#080708] px-2 py-0.5 text-xs font-semibold text-[#f5eded]">
                          <CheckCircle2 size={12} className="text-emerald-400" />
                          {t.score}/10
                        </span>
                      </div>
                      <p className="m-0 text-xs font-medium text-[#f5eded]">{t.question}</p>
                      <p className="m-0 mt-1.5 text-xs text-[#b89ea4]">
                        <strong className="text-[#d6c2c7]">Your answer:</strong> {t.answer}
                      </p>
                      <p className="m-0 mt-1.5 text-xs text-[#d6c2c7]">{t.feedback}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
