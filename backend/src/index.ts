import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { env } from './config/env';
import { repo } from './db';
import courtsRouter from './routes/courts';
import eventsRouter from './routes/events';
import matchesRouter from './routes/matches';
import paymentsRouter from './routes/payments';
import playersRouter from './routes/players';
import teamsRouter from './routes/teams';
import tournamentsRouter from './routes/tournaments';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  res.json({
    ok: true,
    storage: repo.mode,
    players: await repo.supportsPlayers().catch(() => false),
    matchEvents: await repo.supportsMatchEvents().catch(() => false),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/tournaments', tournamentsRouter);
app.use('/api/courts', courtsRouter);
app.use('/api/teams', teamsRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/events', eventsRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/players', playersRouter);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: err.message || 'Error interno del servidor' });
});

app.listen(env.port, () => {
  console.log(`==================================================`);
  console.log(`  TorneoPro API escuchando en http://localhost:${env.port}`);
  console.log(
    `  Base de datos: ${
      repo.mode === 'supabase'
        ? 'Supabase (PostgreSQL)'
        : 'Modo Demo Local (JSON) - configura .env para Supabase'
    }`
  );
  console.log(`==================================================`);
});
