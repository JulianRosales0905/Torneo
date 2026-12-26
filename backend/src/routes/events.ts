import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';

const router = Router();

const createEventSchema = z.object({
  match_id: z.string().min(1, 'Partido requerido'),
  team_id: z.string().min(1, 'Equipo requerido'),
  type: z.enum(['goal', 'own_goal', 'yellow_card', 'red_card']),
  player_name: z.string().trim().min(2, 'Escribe el nombre del jugador').max(60),
  minute: z.number().int().min(0).max(240).nullable().optional().default(null),
});

router.get('/', async (req, res, next) => {
  try {
    const tournamentId =
      typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    if (!tournamentId) {
      return res.status(400).json({ error: 'El parámetro tournamentId es obligatorio' });
    }
    res.json(await repo.listMatchEvents(tournamentId));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos inválidos',
        details: parsed.error.flatten(),
      });
    }
    const match = await repo.getMatch(parsed.data.match_id);
    if (!match) return res.status(404).json({ error: 'Partido no encontrado' });
    if (![match.home_team_id, match.away_team_id].includes(parsed.data.team_id)) {
      return res.status(400).json({ error: 'El equipo no participa en este partido.' });
    }
    const created = await repo.createMatchEvent({
      ...parsed.data,
      tournament_id: match.tournament_id,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteMatchEvent(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Evento no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
