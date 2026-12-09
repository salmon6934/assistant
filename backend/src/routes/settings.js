import { Router } from 'express';
import { getApiKeyStatus, updateRuntimeKeys } from '../config/runtimeConfig.js';

const router = Router();

router.get('/keys', (_req, res) => {
  res.json(getApiKeyStatus());
});

router.put('/keys', (req, res) => {
  const { groqApiKey, geminiApiKey, freemodelApiKey, defaultProvider, spotifyClientId } =
    req.body ?? {};
  const status = updateRuntimeKeys({
    groqApiKey,
    geminiApiKey,
    freemodelApiKey,
    defaultProvider,
    spotifyClientId,
  });
  res.json(status);
});

export default router;
