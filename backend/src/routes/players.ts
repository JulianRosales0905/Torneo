import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';

const router = Router();

const rosterSchema = z.object({
  players: z
    .array(
      z.object({
        name: z.string().trim().min(2, 'Cada jugador necesita un nombre').max(60),
        number: z.number().int().min(0).max(999).nullable().optional().default(null),
      })
    )
    .max(40, 'Máximo 40 jugadores por equipo'),
});

router.get('/', async (req, res, next) => {
  try {
    const tournamentId =
      typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    if (!tournamentId) {
      return res.status(400).json({ error: 'El parámetro tournamentId es obligatorio' });
    }
    res.json(await repo.listPlayers(tournamentId));
  } catch (err) {
    next(err);
  }
});

// Guarda la lista completa de jugadores de un equipo (reemplaza la anterior)
router.put('/team/:teamId', async (req, res, next) => {
  try {
    const parsed = rosterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos inválidos',
        details: parsed.error.flatten(),
      });
    }
    const team = await repo.getTeam(req.params.teamId);
    if (!team) return res.status(404).json({ error: 'Equipo no encontrado' });

    const names = parsed.data.players.map((p) => p.name.toLocaleLowerCase('es'));
    const repeated = names.find((n, i) => names.indexOf(n) !== i);
    if (repeated) {
      return res.status(400).json({ error: `Hay un jugador repetido: ${repeated}` });
    }
    const numbers = parsed.data.players.map((p) => p.number).filter((n) => n !== null);
    const repeatedNumber = numbers.find((n, i) => numbers.indexOf(n) !== i);
    if (repeatedNumber !== undefined) {
      return res.status(400).json({ error: `El número ${repeatedNumber} está repetido` });
    }

    res.json(await repo.replaceTeamPlayers(team, parsed.data.players));
  } catch (err) {
    next(err);
  }
});

export default router;
