import { Router } from 'express';
import {
  addAllowedApp,
  listAllowedApps,
  listInstalledStartApps,
  removeAllowedApp,
} from '../tools/apps/allowlist.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({ apps: listAllowedApps() });
});

router.get('/installed', async (_req, res, next) => {
  try {
    const apps = await listInstalledStartApps();
    res.json({ apps });
  } catch (err) {
    next(err);
  }
});

router.post('/', (req, res) => {
  const { key, displayName, aliases, type, target, args, cwd } = req.body ?? {};
  try {
    const created = addAllowedApp({ key, displayName, aliases, type, target, args, cwd });
    return res.status(201).json({ app: created });
  } catch (err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_APP_ENTRY',
        message: err.message,
      },
    });
  }
});

router.delete('/:key', (req, res) => {
  const removed = removeAllowedApp(req.params.key);
  if (!removed) {
    return res.status(404).json({
      error: {
        code: 'APP_NOT_FOUND',
        message: 'Application not found in allowlist.',
      },
    });
  }
  return res.json({ removed: true, key: req.params.key });
});

export default router;
