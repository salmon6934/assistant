import express from 'express';
import cors from 'cors';
import { config } from './config/env.js';
import healthRouter from './routes/health.js';
import chatRouter from './routes/chat.js';
import providersRouter from './routes/providers.js';
import toolsRouter from './routes/tools.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/providers', providersRouter);
  app.use('/api/tools', toolsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  app.listen(config.port, () => {
    console.log(`Assistant backend listening on http://localhost:${config.port}`);
  });
}

export default app;
