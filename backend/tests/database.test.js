import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../src/database/migrations.js';
import { ConversationManager } from '../src/assistant/conversationManager.js';
import { MemoryService } from '../src/memory/memoryService.js';
import { InterviewService } from '../src/interview/interviewService.js';

function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quixi-db-test-'));
  const dbPath = path.join(dir, 'test.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  return {
    db,
    cleanup() {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('SQLite migrations, ConversationManager channels, MemoryService, and InterviewService', async () => {
  const { db, cleanup } = createTempDb();
  try {
    // 1. ConversationManager channel separation (chat vs voice)
    const convMgr = new ConversationManager({ dbProvider: () => db });
    convMgr.buildContextMessages('v1', 'hello', { channel: 'voice' });
    convMgr.appendTurn('v1', 'hello', 'hi there', { channel: 'voice' });
    convMgr.appendTurn('c1', 'text hi', 'hello', { channel: 'chat' });

    const voiceList = convMgr.listConversations({ channel: 'voice' });
    const chatList = convMgr.listConversations({ channel: 'chat' });
    assert.equal(voiceList.length, 1);
    assert.equal(voiceList[0].id, 'v1');
    assert.equal(chatList.length, 1);
    assert.equal(chatList[0].id, 'c1');

    // 2. MemoryService CRUD & retrieval
    const memSvc = new MemoryService({ dbProvider: () => db });
    const created = memSvc.createMemory({
      key: 'resume_location',
      category: 'files',
      content: 'My resumes are saved in E:\\Resume.',
      importance: 3,
    });
    assert.equal(created.category, 'files');
    const hits = memSvc.retrieveRelevantMemories('where is my resume?', { limit: 3, minScore: 0.2 });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].key, 'resume_location');

    memSvc.deleteMemory(created.id);
    assert.equal(memSvc.listMemories().length, 0);

    // 3. InterviewService full lifecycle with mocked LLM
    let callIdx = 0;
    const mockLlm = async () => {
      callIdx += 1;
      if (callIdx === 1) return { json: { question: 'Explain event loop in Node.js.' } };
      if (callIdx === 2) {
        return {
          json: {
            score: 7,
            feedback: 'Good overview.',
            strengths: ['Clear'],
            improvements: ['Mention microtasks'],
            shouldFollowUp: true,
            followUpQuestion: 'How do microtasks differ from macrotasks?',
          },
        };
      }
      if (callIdx === 3) {
        return {
          json: {
            score: 8,
            feedback: 'Accurate.',
            strengths: ['Precise'],
            improvements: [],
            shouldFollowUp: false,
            nextQuestion: 'How do you index SQLite tables?',
          },
        };
      }
      return {
        json: {
          overallScore: 7.5,
          resumeScore: 8,
          interviewPerformance: 7.5,
          knowledge: 8,
          speakingSkills: 7,
          acceptanceProbability: 78,
          verdict: 'Good Fit',
          summary: 'Solid backend fundamentals.',
          insights: ['Keep examples concise.', 'Mention microtasks upfront.', 'Quantify impact.'],
          strengths: ['Node.js'],
          areasToImprove: ['Concurrency'],
          recommendedTopics: ['SQLite WAL'],
        },
      };
    };

    const interview = new InterviewService({ dbProvider: () => db, llmJsonFn: mockLlm });
    const started = await interview.createSession({
      role: 'Backend Engineer',
      difficulty: 'mid',
      jobDescription: 'Node.js & SQLite',
      resumeText: '3 years Node.js',
      totalQuestions: 2,
    });
    assert.equal(started.turns.length, 1);

    const afterFirst = await interview.submitAnswer(started.session.id, {
      answer: 'Node uses libuv to handle async I/O.',
    });
    assert.equal(afterFirst.turns[1].questionType, 'followup');

    const afterFollowUp = await interview.submitAnswer(started.session.id, {
      answer: 'Promises run in the microtask queue before timers.',
    });
    assert.equal(afterFollowUp.session.currentQuestionIndex, 2);

    const finished = await interview.finishSession(started.session.id);
    assert.equal(finished.session.status, 'completed');
    assert.equal(finished.session.report.acceptanceProbability, 78);
    assert.equal(finished.session.report.insights.length, 3);
  } finally {
    cleanup();
  }
});
