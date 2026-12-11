import express, { Router } from 'express';
import { PDFParse } from 'pdf-parse';
import { interviewService } from '../interview/interviewService.js';

const router = Router();

router.get('/sessions', (req, res, next) => {
  try {
    const sessions = interviewService.listSessions({ limit: req.query?.limit });
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions', async (req, res, next) => {
  try {
    const { role, difficulty, focusArea, jobDescription, resumeText, totalQuestions } = req.body ?? {};
    const result = await interviewService.createSession({
      role,
      difficulty,
      focusArea,
      jobDescription,
      resumeText,
      totalQuestions,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/parse-resume',
  express.raw({ type: ['application/pdf', 'text/plain', 'application/octet-stream'], limit: '10mb' }),
  async (req, res, next) => {
    try {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        return res.status(400).json({
          error: { code: 'EMPTY_RESUME_FILE', message: 'Resume file is empty.' },
        });
      }
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (contentType.includes('pdf') || buf.subarray(0, 4).toString('ascii') === '%PDF') {
        const parser = new PDFParse({ data: buf });
        try {
          const parsed = await parser.getText();
          return res.json({ text: String(parsed?.text || '').trim() });
        } finally {
          await parser.destroy().catch(() => {});
        }
      }
      return res.json({ text: buf.toString('utf8').trim() });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/sessions/:id', (req, res, next) => {
  try {
    const result = interviewService.getSession(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/sessions/:id', (req, res, next) => {
  try {
    const result = interviewService.deleteSession(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/answer', async (req, res, next) => {
  try {
    const { answer } = req.body ?? {};
    const result = await interviewService.submitAnswer(req.params.id, { answer });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/finish', async (req, res, next) => {
  try {
    const result = await interviewService.finishSession(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
