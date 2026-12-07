import { Router } from 'express';
import { memoryService } from '../memory/memoryService.js';

const router = Router();

router.get('/', (req, res, next) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 50;

    const memories = query
      ? memoryService.retrieveRelevantMemories(query, { limit })
      : memoryService.listMemories({ category, limit });

    res.json({ count: memories.length, memories });
  } catch (err) {
    next(err);
  }
});

router.post('/', (req, res, next) => {
  try {
    const memory = memoryService.createMemory({
      ...(req.body ?? {}),
      source: 'user',
    });
    res.status(201).json(memory);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', (req, res, next) => {
  try {
    const memory = memoryService.updateMemory(Number(req.params.id), req.body ?? {});
    res.json(memory);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    const result = memoryService.deleteMemory(Number(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
