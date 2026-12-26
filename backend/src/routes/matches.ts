import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';
import { detectScheduleConflicts } from '../services/conflictService';

const router = Router();

const matchStageEnum = z.enum([
  'league',
  'group',
  'round_of_16',
  'quarterfinal',
  'semifinal',
  'third_place',
  'final',
]);

const matchStatusEnum = z.enum(['scheduled', 'in_progress', 'finished', 'postponed']);

const createMatchSchema = z.object({
  tournament_id: z.string().min(1),
  home_team_id: z.string().nullable().optional().default(null),
  away_team_id: z.string().nullable().optional().default(null),
  court_id: z.string().nullable().optional().default(null),
  scheduled_at: z.string().nullable().optional().default(null),
  duration_minutes: z.number().int().min(15).max(240).optional().default(60),
  stage: matchStageEnum.optional().default('league'),
  group_name: z.string().nullable().optional().default(null),
  round_number: z.number().int().min(1).optional().default(1),
  bracket_slot: z.number().int().min(1).nullable().optional().default(null),
  home_score: z.number().int().min(0).nullable().optional().default(null),
  away_score: z.number().int().min(0).nullable().optional().default(null),
  // Sin default: solo se envían a la BD cuando se usan (columnas opcionales)
  home_penalties: z.number().int().min(0).max(50).nullable().optional(),
  away_penalties: z.number().int().min(0).max(50).nullable().optional(),
  status: matchStatusEnum.optional().default('scheduled'),
  notes: z.string().optional().default(''),
  allow_conflicts: z.boolean().optional().default(false),
});

const updateMatchSchema = createMatchSchema.omit({ tournament_id: true }).partial();

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    const courtId = typeof req.query.courtId === 'string' ? req.query.courtId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const matches = await repo.listMatches({ tournamentId, courtId, status });
    res.json(matches);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    const { allow_conflicts, ...matchInput } = parsed.data;

    if (
      matchInput.home_team_id &&
      matchInput.away_team_id &&
      matchInput.home_team_id === matchInput.away_team_id
    ) {
      return res.status(400).json({ error: 'Un equipo no puede jugar contra sí mismo.' });
    }

    if (!allow_conflicts && matchInput.scheduled_at) {
      const [allMatches, courts, teams, blackouts] = await Promise.all([
        repo.listMatches(),
        repo.listCourts(),
        repo.listTeams(),
        repo.listCourtBlackouts().catch(() => []),
      ]);
      const conflicts = detectScheduleConflicts(
        matchInput,
        allMatches,
        new Map(courts.map((c) => [c.id, c])),
        new Map(teams.map((t) => [t.id, t])),
        blackouts
      );
      if (conflicts.length > 0) {
        return res.status(409).json({
          error: 'Se detectaron conflictos de horario o cancha.',
          conflicts,
        });
      }
    }

    const created = await repo.createMatch(matchInput);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const existing = await repo.getMatch(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Partido no encontrado' });

    const parsed = updateMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    const { allow_conflicts, ...patch } = parsed.data;
    const merged = { ...existing, ...patch };

    if (merged.home_team_id && merged.away_team_id && merged.home_team_id === merged.away_team_id) {
      return res.status(400).json({ error: 'Un equipo no puede jugar contra sí mismo.' });
    }

    if (!allow_conflicts && merged.scheduled_at) {
      const [allMatches, courts, teams, blackouts] = await Promise.all([
        repo.listMatches(),
        repo.listCourts(),
        repo.listTeams(),
        repo.listCourtBlackouts().catch(() => []),
      ]);
      const conflicts = detectScheduleConflicts(
        merged,
        allMatches,
        new Map(courts.map((c) => [c.id, c])),
        new Map(teams.map((t) => [t.id, t])),
        blackouts
      );
      if (conflicts.length > 0) {
        return res.status(409).json({
          error: 'Se detectaron conflictos de horario o cancha.',
          conflicts,
        });
      }
    }

    const updated = await repo.updateMatch(req.params.id, patch);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteMatch(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Partido no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
