import { Router } from 'express';
import {
  disconnectSpotify,
  getSpotifyAuthorizeUrl,
  getSpotifyStatus,
  handleSpotifyCallback,
} from '../tools/media/spotifyService.js';

const router = Router();

router.get('/status', (_req, res) => {
  res.json(getSpotifyStatus());
});

router.get('/auth', (_req, res, next) => {
  try {
    const authUrl = getSpotifyAuthorizeUrl();
    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
});

router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) {
    return res
      .status(400)
      .send(
        `<html><body style="font-family:sans-serif;background:#0b0e14;color:#eef2f7;padding:2rem;"><h2>Spotify authorization failed</h2><p>${String(error)}</p></body></html>`
      );
  }

  try {
    await handleSpotifyCallback({ code: String(code || ''), state: String(state || '') });
    return res.send(
      '<html><body style="font-family:sans-serif;background:#0b0e14;color:#eef2f7;padding:2rem;"><h2>Spotify connected to Quixi!</h2><p>You can close this browser tab and return to Quixi.</p></body></html>'
    );
  } catch (err) {
    return res
      .status(400)
      .send(
        `<html><body style="font-family:sans-serif;background:#0b0e14;color:#eef2f7;padding:2rem;"><h2>Spotify callback error</h2><p>${err.message}</p></body></html>`
      );
  }
});

router.post('/disconnect', (_req, res) => {
  res.json(disconnectSpotify());
});

export default router;
