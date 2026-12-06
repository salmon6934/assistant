import { Router } from 'express';
import {
  getDefaultProviderName,
  listProviders,
  setDefaultProvider,
} from '../llm/providerRegistry.js';
import { failoverTracker } from '../llm/failover.js';

const router = Router();

router.get('/', (_req, res) => {
  const providers = listProviders().map((p) => ({
    ...p,
    health: failoverTracker.getStatus(p.id),
  }));

  res.json({
    defaultProvider: getDefaultProviderName(),
    providers,
  });
});

router.put('/default', (req, res, next) => {
  try {
    const { provider } = req.body ?? {};
    if (typeof provider !== 'string' || provider.trim().length === 0) {
      return res.status(400).json({
        error: {
          code: 'INVALID_PROVIDER',
          message: 'Field "provider" is required and must be a non-empty string.',
        },
      });
    }

    const updated = setDefaultProvider(provider);
    return res.json({
      defaultProvider: updated,
      providers: listProviders(),
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
