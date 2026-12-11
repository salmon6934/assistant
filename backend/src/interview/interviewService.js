import crypto from 'node:crypto';
import { getDb } from '../database/db.js';
import { callInterviewLlmJson } from './interviewLlm.js';

const ALLOWED_DIFFICULTIES = new Set(['junior', 'mid', 'senior']);

function makeError(message, code, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function mapSession(row) {
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    difficulty: row.difficulty,
    focusArea: row.focus_area || '',
    jobDescription: row.job_description || '',
    resumeText: row.resume_text || '',
    totalQuestions: row.total_questions,
    currentQuestionIndex: row.current_question_index,
    status: row.status,
    overallScore: row.overall_score,
    report: safeJsonParse(row.report_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function mapTurn(row) {
  if (!row) return null;
  return {
    id: row.id,
    sessionId: row.session_id,
    turnIndex: row.turn_index,
    questionType: row.question_type,
    question: row.question,
    answer: row.answer,
    score: row.score,
    feedback: row.feedback,
    strengths: safeJsonParse(row.strengths_json, []),
    improvements: safeJsonParse(row.improvements_json, []),
    createdAt: row.created_at,
    answeredAt: row.answered_at,
  };
}

export class InterviewService {
  constructor({ dbProvider = getDb, llmJsonFn = callInterviewLlmJson } = {}) {
    this.dbProvider = dbProvider;
    this.llmJsonFn = llmJsonFn;
  }

  listSessions({ limit = 30 } = {}) {
    const db = this.dbProvider();
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const rows = db
      .prepare(
        `SELECT s.*, COUNT(t.id) AS turn_count
         FROM interview_sessions s
         LEFT JOIN interview_turns t ON t.session_id = s.id
         GROUP BY s.id
         ORDER BY s.updated_at DESC
         LIMIT ?`
      )
      .all(safeLimit);

    return rows.map((r) => ({
      ...mapSession(r),
      turnCount: r.turn_count || 0,
    }));
  }

  getSession(sessionId) {
    const db = this.dbProvider();
    const row = db.prepare('SELECT * FROM interview_sessions WHERE id = ?').get(sessionId);
    if (!row) {
      throw makeError('Interview session not found.', 'INTERVIEW_SESSION_NOT_FOUND', 404);
    }
    const turns = db
      .prepare('SELECT * FROM interview_turns WHERE session_id = ? ORDER BY id ASC')
      .all(sessionId)
      .map(mapTurn);
    return {
      session: mapSession(row),
      turns,
    };
  }

  deleteSession(sessionId) {
    const db = this.dbProvider();
    const info = db.prepare('DELETE FROM interview_sessions WHERE id = ?').run(sessionId);
    if (info.changes === 0) {
      throw makeError('Interview session not found.', 'INTERVIEW_SESSION_NOT_FOUND', 404);
    }
    return { deleted: true, id: sessionId };
  }

  async createSession({
    role,
    difficulty = 'mid',
    focusArea = '',
    jobDescription = '',
    resumeText = '',
    totalQuestions = 5,
  } = {}) {
    const cleanJd = String(jobDescription || '').trim().slice(0, 6000);
    const cleanResume = String(resumeText || '').trim().slice(0, 6000);
    const cleanRole = String(role || '').trim() || (cleanJd ? 'Target Role' : '');
    if (!cleanRole) {
      throw makeError(
        'Role or Job Description is required to start an interview.',
        'INVALID_INTERVIEW_ROLE',
        400
      );
    }
    const cleanDifficulty = String(difficulty || 'mid').trim().toLowerCase();
    if (!ALLOWED_DIFFICULTIES.has(cleanDifficulty)) {
      throw makeError(
        'Difficulty must be junior, mid, or senior.',
        'INVALID_INTERVIEW_DIFFICULTY',
        400
      );
    }
    const safeTotal = Math.min(Math.max(Math.round(Number(totalQuestions) || 5), 2), 10);
    const cleanFocus = String(focusArea || '').trim().slice(0, 200);

    const contextParts = [
      `Start a ${cleanDifficulty}-level interview for the role "${cleanRole}".`,
      cleanFocus ? `Focus areas: ${cleanFocus}.` : '',
      cleanJd ? `Job Description:\n${cleanJd}` : '',
      cleanResume ? `Candidate Resume:\n${cleanResume}` : '',
      `Generate the first interview question (1 of ${safeTotal}). Keep it concise and conversational so it sounds natural when spoken aloud.`,
    ].filter(Boolean);

    const { json } = await this.llmJsonFn({
      messages: [
        {
          role: 'system',
          content:
            'You are a technical/professional interviewer. Return ONLY valid JSON with shape {"question": "..."}. Ask clear, realistic, single-topic opening interview questions tailored to the job description and candidate resume when provided.',
        },
        {
          role: 'user',
          content: contextParts.join('\n\n'),
        },
      ],
      temperature: 0.7,
      maxTokens: 350,
    });

    const firstQuestion = String(json?.question || '').trim();
    if (!firstQuestion) {
      throw makeError('Failed to generate opening interview question.', 'INTERVIEW_GENERATION_FAILED', 502);
    }

    const db = this.dbProvider();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `INSERT INTO interview_sessions
         (id, role, difficulty, focus_area, job_description, resume_text, total_questions, current_question_index, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'in_progress', ?, ?)`
      ).run(
        id,
        cleanRole,
        cleanDifficulty,
        cleanFocus,
        cleanJd,
        cleanResume,
        safeTotal,
        now,
        now
      );

      db.prepare(
        `INSERT INTO interview_turns
         (session_id, turn_index, question_type, question, created_at)
         VALUES (?, 1, 'main', ?, ?)`
      ).run(id, firstQuestion, now);

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    return this.getSession(id);
  }

  async submitAnswer(sessionId, { answer } = {}) {
    const cleanAnswer = String(answer || '').trim();
    if (!cleanAnswer) {
      throw makeError('Answer text cannot be empty.', 'INVALID_INTERVIEW_ANSWER', 400);
    }

    const { session, turns } = this.getSession(sessionId);
    if (session.status === 'completed') {
      throw makeError('This interview session is already completed.', 'INTERVIEW_ALREADY_COMPLETED', 400);
    }

    const pendingTurn = [...turns].reverse().find((t) => !t.answeredAt);
    if (!pendingTurn) {
      throw makeError('No unanswered question found in this session.', 'INTERVIEW_NO_PENDING_QUESTION', 400);
    }

    const canFollowUp = pendingTurn.questionType === 'main';
    const isFinalMainQuestion =
      pendingTurn.questionType === 'main'
        ? session.currentQuestionIndex >= session.totalQuestions
        : session.currentQuestionIndex >= session.totalQuestions;

    const historyText = turns
      .map(
        (t, idx) =>
          `Turn ${idx + 1} (${t.questionType}): Q: ${t.question}${
            t.answer ? `\nA: ${t.answer}\nScore: ${t.score}/10` : ''
          }`
      )
      .join('\n\n');

    const { json } = await this.llmJsonFn({
      messages: [
        {
          role: 'system',
          content:
            'You are an expert interviewer evaluating a candidate response. Return ONLY valid JSON with keys: ' +
            '{"score": <integer 1-10>, "feedback": "<2-3 concise plain text sentences>", ' +
            '"strengths": ["..."], "improvements": ["..."], ' +
            '"shouldFollowUp": <boolean>, "followUpQuestion": "<string or empty>", "nextQuestion": "<string or empty>"}.',
        },
        {
          role: 'user',
          content:
            `Role: ${session.role} (${session.difficulty})\n` +
            `Progress: Question ${session.currentQuestionIndex} of ${session.totalQuestions}\n` +
            (session.focusArea ? `Focus: ${session.focusArea}\n` : '') +
            (session.jobDescription ? `Job Description:\n${session.jobDescription.slice(0, 2500)}\n\n` : '') +
            (session.resumeText ? `Candidate Resume:\n${session.resumeText.slice(0, 2500)}\n\n` : '') +
            `\nPrevious turns:\n${historyText}\n\n` +
            `Current question (${pendingTurn.questionType}): ${pendingTurn.question}\n` +
            `Candidate answer: ${cleanAnswer}\n\n` +
            `Rules:\n` +
            `- Evaluate honestly on a 1-10 scale.\n` +
            `- Set shouldFollowUp=true ONLY if ${
              canFollowUp
                ? 'the answer is vague, incomplete, or warrants a targeted 1-step follow-up probe, and provide followUpQuestion.'
                : 'NEVER (this is already a follow-up, so set shouldFollowUp=false).'
            }\n` +
            `- If shouldFollowUp is false and there are more main questions remaining (${
              isFinalMainQuestion ? 'NO MORE main questions remaining — leave nextQuestion empty' : `generate main question ${session.currentQuestionIndex + 1} of ${session.totalQuestions} in nextQuestion, avoiding topics already covered`
            }).`,
        },
      ],
      temperature: 0.55,
      maxTokens: 700,
    });

    const score = Math.min(10, Math.max(1, Math.round(Number(json?.score) || 6)));
    const feedback = String(json?.feedback || 'Answer recorded.').trim();
    const strengths = Array.isArray(json?.strengths)
      ? json.strengths.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
      : [];
    const improvements = Array.isArray(json?.improvements)
      ? json.improvements.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
      : [];

    const wantsFollowUp = canFollowUp && Boolean(json?.shouldFollowUp) && String(json?.followUpQuestion || '').trim().length > 0;
    const followUpQuestion = wantsFollowUp ? String(json.followUpQuestion).trim() : '';
    const nextMainQuestion = !wantsFollowUp && !isFinalMainQuestion ? String(json?.nextQuestion || '').trim() : '';

    const db = this.dbProvider();
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE interview_turns
         SET answer = ?, score = ?, feedback = ?, strengths_json = ?, improvements_json = ?, answered_at = ?
         WHERE id = ?`
      ).run(
        cleanAnswer,
        score,
        feedback,
        JSON.stringify(strengths),
        JSON.stringify(improvements),
        now,
        pendingTurn.id
      );

      if (wantsFollowUp) {
        db.prepare(
          `INSERT INTO interview_turns
           (session_id, turn_index, question_type, question, created_at)
           VALUES (?, ?, 'followup', ?, ?)`
        ).run(sessionId, session.currentQuestionIndex, followUpQuestion, now);

        db.prepare('UPDATE interview_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
      } else if (!isFinalMainQuestion) {
        const nextIdx = session.currentQuestionIndex + 1;
        const fallbackQ =
          nextMainQuestion ||
          `Walk me through a challenging ${session.role} problem you solved and how you measured its impact.`;

        db.prepare(
          `INSERT INTO interview_turns
           (session_id, turn_index, question_type, question, created_at)
           VALUES (?, ?, 'main', ?, ?)`
        ).run(sessionId, nextIdx, fallbackQ, now);

        db.prepare(
          'UPDATE interview_sessions SET current_question_index = ?, updated_at = ? WHERE id = ?'
        ).run(nextIdx, now, sessionId);
      } else {
        db.prepare('UPDATE interview_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    if (!wantsFollowUp && isFinalMainQuestion) {
      return this.finishSession(sessionId);
    }

    return this.getSession(sessionId);
  }

  async finishSession(sessionId) {
    const { session, turns } = this.getSession(sessionId);
    if (session.status === 'completed' && session.report) {
      return { session, turns };
    }

    const answeredTurns = turns.filter((t) => t.answeredAt);
    const avgScore =
      answeredTurns.length > 0
        ? Number(
            (
              answeredTurns.reduce((sum, t) => sum + (Number(t.score) || 0), 0) /
              answeredTurns.length
            ).toFixed(1)
          )
        : 0;

    const transcriptText = answeredTurns
      .map(
        (t, idx) =>
          `Q${idx + 1} (${t.questionType}): ${t.question}\nAnswer: ${t.answer}\nScore: ${t.score}/10\nFeedback: ${t.feedback}`
      )
      .join('\n\n');

    const clampTen = (val, fallback) =>
      Number.isFinite(Number(val))
        ? Math.min(10, Math.max(0, Number(Number(val).toFixed(1))))
        : fallback;

    let report = {
      overallScore: avgScore,
      resumeScore: session.resumeText ? avgScore : 0,
      interviewPerformance: avgScore,
      knowledge: avgScore,
      speakingSkills: avgScore,
      acceptanceProbability: Math.min(95, Math.max(5, Math.round(avgScore * 9))),
      verdict: avgScore >= 7.5 ? 'Strong Fit' : avgScore >= 5.5 ? 'Developing' : 'Needs Practice',
      summary:
        answeredTurns.length > 0
          ? `Completed ${answeredTurns.length} interview responses with an average score of ${avgScore}/10.`
          : 'Interview ended before any answers were submitted.',
      insights: [],
      strengths: [],
      areasToImprove: [],
      recommendedTopics: [],
    };

    if (answeredTurns.length > 0) {
      const { json } = await this.llmJsonFn({
        messages: [
          {
            role: 'system',
            content:
              'You are a senior hiring manager writing a final interview performance report. Return ONLY valid JSON: ' +
              '{"overallScore": <number 0-10>, "resumeScore": <number 0-10>, "interviewPerformance": <number 0-10>, ' +
              '"knowledge": <number 0-10>, "speakingSkills": <number 0-10>, "acceptanceProbability": <integer 0-100>, ' +
              '"verdict": "<Strong Hire|Good Fit|Needs Practice|Early Stage>", ' +
              '"summary": "<2-3 concise plain text sentences>", ' +
              '"insights": ["<3 to 5 specific actionable insights>"], ' +
              '"strengths": ["..."], "areasToImprove": ["..."], "recommendedTopics": ["..."]}.',
          },
          {
            role: 'user',
            content:
              `Role: ${session.role} (${session.difficulty})\n` +
              `Average turn score: ${avgScore}/10\n` +
              (session.jobDescription ? `\nJob Description:\n${session.jobDescription.slice(0, 2500)}\n` : '') +
              (session.resumeText ? `\nCandidate Resume:\n${session.resumeText.slice(0, 2500)}\n` : '\nCandidate Resume: Not provided\n') +
              `\nTranscript:\n${transcriptText}`,
          },
        ],
        temperature: 0.4,
        maxTokens: 900,
      });

      report = {
        overallScore: clampTen(json?.overallScore, avgScore),
        resumeScore: clampTen(json?.resumeScore, report.resumeScore),
        interviewPerformance: clampTen(json?.interviewPerformance, avgScore),
        knowledge: clampTen(json?.knowledge, avgScore),
        speakingSkills: clampTen(json?.speakingSkills, avgScore),
        acceptanceProbability: Number.isFinite(Number(json?.acceptanceProbability))
          ? Math.min(100, Math.max(0, Math.round(Number(json.acceptanceProbability))))
          : report.acceptanceProbability,
        verdict: String(json?.verdict || report.verdict).trim(),
        summary: String(json?.summary || report.summary).trim(),
        insights: Array.isArray(json?.insights)
          ? json.insights.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
        strengths: Array.isArray(json?.strengths)
          ? json.strengths.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
        areasToImprove: Array.isArray(json?.areasToImprove)
          ? json.areasToImprove.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
        recommendedTopics: Array.isArray(json?.recommendedTopics)
          ? json.recommendedTopics.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
      };
    }

    const db = this.dbProvider();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE interview_sessions
       SET status = 'completed', overall_score = ?, report_json = ?, updated_at = ?, completed_at = ?
       WHERE id = ?`
    ).run(report.overallScore, JSON.stringify(report), now, now, sessionId);

    return this.getSession(sessionId);
  }
}

export const interviewService = new InterviewService();
