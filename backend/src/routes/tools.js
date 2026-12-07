import { Router } from 'express';
import { toolRegistry } from '../tools/registry.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    tools: toolRegistry.getDefinitions(),
  });
});

router.get('/logs', (req, res) => {
  const limit = Number(req.query.limit) || 25;
  res.json({
    logs: toolRegistry.getLogs(Math.min(Math.max(limit, 1), 100)),
  });
});

export default router;
