import cors from 'cors';
import express from 'express';
import apiRouter from './routes/api';
import { lstmService } from './modules/lstmModel';

const PORT = Number(process.env.PORT ?? 4000);

async function bootstrap() {
  const app = express();

  app.use(
    cors({
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    })
  );
  app.use(express.json({ limit: '5mb' }));

  app.use('/api', apiRouter);

  app.get('/', (_req, res) => {
    res.json({
      name: 'AI-Based Smart Posture Monitoring & Correction Backend',
      docs: '/api/health',
    });
  });

  await lstmService.initialize();

  app.listen(PORT, () => {
    console.log(`[Backend] Express/TypeScript server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Backend] Fatal startup error:', err);
  process.exit(1);
});
