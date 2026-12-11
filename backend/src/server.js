import express from 'express';
import cors from 'cors';
import { config } from './config/env.js';
import { getDb } from './database/db.js';
import { loadRuntimeConfigToEnv } from './config/runtimeConfig.js';
import healthRouter from './routes/health.js';
import chatRouter from './routes/chat.js';
import providersRouter from './routes/providers.js';
import toolsRouter from './routes/tools.js';
import { notesRouter, tasksRouter } from './routes/productivity.js';
import memoryRouter from './routes/memory.js';
import voiceRouter from './routes/voice.js';
import appsRouter from './routes/apps.js';
import spotifyRouter from './routes/spotify.js';
import settingsRouter from './routes/settings.js';
import interviewRouter from './routes/interview.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origin === 'null' || origin === config.corsOrigin) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS origin not allowed: ${origin}`));
      },
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/providers', providersRouter);
  app.use('/api/tools', toolsRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/memories', memoryRouter);
  app.use('/api/voice', voiceRouter);
  app.use('/api/apps', appsRouter);
  app.use('/api/spotify', spotifyRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/interview', interviewRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  getDb();
  loadRuntimeConfigToEnv();
  app.listen(config.port, () => {
    console.log(`Assistant backend listening on http://localhost:${config.port}`);
  });
}

export default app;
