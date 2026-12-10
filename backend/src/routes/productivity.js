import { Router } from 'express';
import { productivityService } from '../tools/productivity/productivityService.js';

export const notesRouter = Router();

notesRouter.get('/', (req, res, next) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const notes = productivityService.getNotes({ query, limit });
    res.json({ count: notes.length, notes });
  } catch (err) {
    next(err);
  }
});

notesRouter.post('/', (req, res, next) => {
  try {
    const note = productivityService.createNote(req.body ?? {});
    res.status(201).json(note);
  } catch (err) {
    next(err);
  }
});

export const tasksRouter = Router();

tasksRouter.get('/', (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const tasks = productivityService.listTasks({ status, limit });
    res.json({ count: tasks.length, tasks });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/', (req, res, next) => {
  try {
    const task = productivityService.createTask(req.body ?? {});
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id/complete', (req, res, next) => {
  try {
    const task = productivityService.completeTask({ id: Number(req.params.id) });
    res.json(task);
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/reminders/poll', (_req, res, next) => {
  try {
    const reminders = productivityService.pollDueReminders();
    res.json({ count: reminders.length, reminders });
  } catch (err) {
    next(err);
  }
});
