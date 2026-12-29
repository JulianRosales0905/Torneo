import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';
import { detectScheduleConflicts } from '../services/conflictService';
import { BracketTooLargeError, buildFixtureMatches } from '../services/fixtureService';
import { scheduleWithGemini } from '../services/geminiSchedulerService';
import { findFreeSlot, getKnockoutOutcome, KNOCKOUT_STAGES } from '../services/knockoutService';
import { calculateStandings } from '../services/standingsService';
import { CreateMatchInput, Match, MatchStage } from '../types';

const router = Router();

const createTournamentSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  sport: z.string().default('futbol'),
  format: z.enum(['league', 'knockout', 'groups_playoffs']).default('league'),
  points_win: z.number().int().min(0).default(3),
  points_draw: z.number().int().min(0).default(1),
  points_loss: z.number().int().min(0).default(0),
  match_duration_minutes: z.number().int().min(15).max(240).default(60),
  registration_fee: z.number().min(0).optional().default(0),
  num_groups: z.number().int().min(1).max(16).optional().default(2),
  teams_per_group: z.number().int().min(2).max(32).optional().default(4),
  qualifiers_per_group: z.number().int().min(1).max(16).optional().default(2),
  playoff_single_leg: z.boolean().optional().default(true),
  status: z.enum(['draft', 'active', 'finished']).default('active'),
  start_date: z.string().nullable().optional().default(null),
});

const updateTournamentSchema = createTournamentSchema.partial();

const generateFixtureSchema = z.object({
  mode: z.enum(['league', 'groups', 'knockout', 'playoffs_from_groups']),
  doubleRoundRobin: z.boolean().optional().default(false),
  startDate: z.string().optional(),
  playDates: z.array(z.string()).optional(),
  dayStartHour: z.number().int().min(6).max(22).optional().default(15),
  dayEndHour: z.number().int().min(8).max(23).optional().default(22),
  slotGapMinutes: z.number().int().min(0).max(180).optional().default(15),
  matchesPerDayPerCourt: z.number().int().min(1).max(20).optional().default(6),
  nightStartHour: z.number().int().min(12).max(22).optional().default(18),
  qualifiersPerGroup: z.number().int().min(1).max(8).optional().default(2),
  clearExisting: z.boolean().optional().default(false),
  useAi: z.boolean().optional().default(false),
  aiInstructions: z.string().optional().default(''),
  customPairings: z
    .array(
      z.object({
        home_team_id: z.string().nullable(),
        away_team_id: z.string().nullable(),
        stage: z.enum(['round_of_16', 'quarterfinal', 'semifinal', 'final']),
        bracket_slot: z.number().int().min(1).max(16),
      })
    )
    .max(8)
    .optional(),
});

const advanceKnockoutSchema = z.object({
  scheduledAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Fecha inválida')
    .nullable()
    .optional(),
  thirdPlace: z.boolean().optional().default(false),
});

router.get('/', async (_req, res, next) => {
  try {
    const tournaments = await repo.listTournaments();
    res.json(tournaments);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });
    res.json(tournament);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createTournamentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const created = await repo.createTournament(parsed.data);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = updateTournamentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const updated = await repo.updateTournament(req.params.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Torneo no encontrado' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteTournament(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Torneo no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// Standings / Tabla de posiciones
router.get('/:id/standings', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const [teams, matches] = await Promise.all([
      repo.listTeams(tournament.id),
      repo.listMatches({ tournamentId: tournament.id }),
    ]);

    const standings = calculateStandings(tournament, teams, matches);
    res.json(standings);
  } catch (err) {
    next(err);
  }
});

// Generador automático de cruces (Fixture)
router.post('/:id/generate-fixture', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const parsed = generateFixtureSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Opciones inválidas', details: parsed.error.flatten() });
    }

    const opts = {
      ...parsed.data,
      qualifiersPerGroup:
        parsed.data.qualifiersPerGroup ?? tournament.qualifiers_per_group ?? 2,
    };
    const [teams, courts, allMatches, blackouts] = await Promise.all([
      repo.listTeams(tournament.id),
      repo.listCourts(),
      repo.listMatches(),
      repo.listCourtBlackouts().catch(() => []),
    ]);
    const existingMatches = allMatches.filter((m) => m.tournament_id === tournament.id);

    if (teams.length < 2) {
      return res.status(400).json({ error: 'Necesitas al menos 2 equipos en el torneo para generar cruces.' });
    }

    let standingsByGroup;
    if (opts.mode === 'playoffs_from_groups') {
      const standings = calculateStandings(tournament, teams, existingMatches);
      standingsByGroup = standings.byGroup;
      delete standingsByGroup['Sin Grupo'];
      if (Object.keys(standingsByGroup).length === 0) {
        return res.status(400).json({
          error: 'No hay grupos configurados en los equipos. Asigna un grupo (ej. Grupo A, Grupo B) a cada equipo primero.',
        });
      }
    }

    // Partidos a reemplazar: se borran solo después de guardar los nuevos, para no
    // perder el calendario actual si la generación falla.
    const toReplace = !opts.clearExisting
      ? []
      : opts.mode === 'playoffs_from_groups'
      ? existingMatches.filter((m) => KNOCKOUT_STAGES.includes(m.stage))
      : existingMatches;
    const replacedIds = new Set(toReplace.map((m) => m.id));
    const occupied = allMatches.filter((m) => !replacedIds.has(m.id));

    let toCreate = buildFixtureMatches(
      tournament,
      teams,
      courts,
      opts,
      standingsByGroup,
      blackouts,
      occupied
    );
    if (toCreate.length === 0) {
      return res.status(400).json({ error: 'No se pudieron generar cruces con los equipos actuales.' });
    }

    let usedAi = false;
    let aiSummary: string | undefined;
    let aiWarning: string | undefined;

    if (opts.useAi) {
      const aiRes = await scheduleWithGemini(
        tournament,
        toCreate,
        teams,
        courts,
        blackouts,
        opts,
        occupied
      );
      toCreate = aiRes.matches;
      usedAi = aiRes.usedAi;
      aiSummary = aiRes.aiSummary;
      aiWarning = aiRes.aiWarning;
    }

    const created = await repo.createMatchesBulk(toCreate);
    await repo.deleteMatchesByIds([...replacedIds]);

    // Si no hubo turnos suficientes, avisa qué partidos quedaron con choque
    const courtsById = new Map(courts.map((c) => [c.id, c]));
    const teamsById = new Map(teams.map((t) => [t.id, t]));
    const placed = [...occupied, ...created];
    const conflictCount = created.filter(
      (m) => detectScheduleConflicts(m, placed, courtsById, teamsById, blackouts).length > 0
    ).length;

    res.status(201).json({
      count: created.length,
      conflictCount,
      matches: created,
      usedAi,
      aiSummary,
      aiWarning,
    });
  } catch (err) {
    if (err instanceof BracketTooLargeError) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// Avanzar siguiente ronda de eliminación directa (ej. Semifinales -> Final)
router.post('/:id/advance-knockout', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const parsed = advanceKnockoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Opciones inválidas', details: parsed.error.flatten() });
    }

    const [allMatches, courts, teams, blackouts] = await Promise.all([
      repo.listMatches(),
      repo.listCourts(),
      repo.listTeams(tournament.id),
      repo.listCourtBlackouts().catch(() => []),
    ]);

    const mainRounds: MatchStage[] = ['round_of_16', 'quarterfinal', 'semifinal', 'final'];
    const knockoutMatches = allMatches.filter(
      (m) => m.tournament_id === tournament.id && mainRounds.includes(m.stage)
    );
    if (knockoutMatches.length === 0) {
      return res.status(400).json({ error: 'No existen partidos de eliminación directa en este torneo.' });
    }

    const latestStageIdx = Math.max(...knockoutMatches.map((m) => mainRounds.indexOf(m.stage)));
    const currentStage = mainRounds[latestStageIdx];
    if (currentStage === 'final') {
      return res.status(400).json({ error: 'El torneo ya llegó a la Final.' });
    }

    const currentRoundMatches = knockoutMatches
      .filter((m) => m.stage === currentStage)
      .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0));

    const winners: string[] = [];
    const losers: string[] = [];
    for (const m of currentRoundMatches) {
      const outcome = getKnockoutOutcome(m);
      if (!outcome) {
        const isDraw = m.status === 'finished' && m.home_score !== null && m.away_score !== null;
        return res.status(400).json({
          error: isDraw
            ? 'Hay una llave empatada. Registra los penales de ese partido para definir quién avanza.'
            : 'Todos los partidos de la ronda actual deben estar finalizados con marcador antes de avanzar la llave.',
        });
      }
      winners.push(outcome.winnerId!);
      if (outcome.loserId) losers.push(outcome.loserId);
    }

    if (winners.length < 2) {
      return res.status(400).json({ error: 'Se necesitan al menos 2 ganadores para crear la siguiente fase.' });
    }

    const nextStage = mainRounds[latestStageIdx + 1];
    const nextRoundNumber = Math.max(...currentRoundMatches.map((m) => m.round_number)) + 1;
    const activeCourts = courts.filter((c) => c.is_active);
    const duration = tournament.match_duration_minutes || 60;
    const startAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;

    const toCreate: CreateMatchInput[] = [];
    const occupied: Match[] = [...allMatches];
    const addMatch = (stage: MatchStage, home: string | null, away: string | null, slot: number) => {
      const place = startAt
        ? findFreeSlot(startAt, duration, home, away, activeCourts, occupied, teams, blackouts)
        : {
            court_id: activeCourts.length > 0 ? activeCourts[(slot - 1) % activeCourts.length].id : null,
            scheduled_at: null,
          };
      const input: CreateMatchInput = {
        tournament_id: tournament.id,
        home_team_id: home,
        away_team_id: away,
        ...place,
        duration_minutes: duration,
        stage,
        group_name: null,
        round_number: nextRoundNumber,
        bracket_slot: slot,
        home_score: null,
        away_score: null,
        status: 'scheduled',
        notes: '',
      };
      toCreate.push(input);
      occupied.push({ ...input, id: `new-${stage}-${slot}`, created_at: '', updated_at: '' });
    };

    for (let i = 0; i < winners.length; i += 2) {
      addMatch(nextStage, winners[i], winners[i + 1] || null, i / 2 + 1);
    }
    if (nextStage === 'final' && parsed.data.thirdPlace && losers.length === 2) {
      addMatch('third_place', losers[0], losers[1], 1);
    }

    const created = await repo.createMatchesBulk(toCreate);
    res.status(201).json({ stage: nextStage, matches: created });
  } catch (err) {
    next(err);
  }
});

// Deshacer la última fase eliminatoria (o todas las llaves si all=true) sin tocar fase de grupos
router.post('/:id/rollback-knockout', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const knockoutOrder = KNOCKOUT_STAGES;

    const matches = await repo.listMatches({ tournamentId: tournament.id });
    const knockoutMatches = matches.filter((m) => knockoutOrder.includes(m.stage));
    if (knockoutMatches.length === 0) {
      return res.status(400).json({ error: 'No hay rondas eliminatorias para deshacer.' });
    }

    const rollbackAll = Boolean(req.body?.all);
    if (rollbackAll) {
      const removed = await repo.deleteMatchesByTournament(tournament.id, knockoutOrder);
      return res.json({ removed, stage: 'all' });
    }

    // Find latest stage present and delete only that stage
    let latestIdx = -1;
    for (const m of knockoutMatches) {
      const idx = knockoutOrder.indexOf(m.stage);
      if (idx > latestIdx) latestIdx = idx;
    }
    const latestStage = knockoutOrder[latestIdx];
    // La final y el tercer puesto se crean juntos, así que también se deshacen juntos
    const stagesToRemove: MatchStage[] =
      latestStage === 'final' || latestStage === 'third_place'
        ? ['final', 'third_place']
        : [latestStage];
    const removed = await repo.deleteMatchesByTournament(tournament.id, stagesToRemove);
    res.json({ removed, stage: latestStage });
  } catch (err) {
    next(err);
  }
});

// Reiniciar todos los marcadores del torneo (deja tabla en 0 sin borrar calendario de grupos)
router.post('/:id/reset-scores', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const clearKnockout = req.body?.clearKnockout !== false;
    if (clearKnockout && tournament.format === 'groups_playoffs') {
      await repo.deleteMatchesByTournament(tournament.id, KNOCKOUT_STAGES);
    }

    const matches = await repo.listMatches({ tournamentId: tournament.id });
    let resetCount = 0;
    for (const m of matches) {
      if (m.home_score !== null || m.away_score !== null || m.status !== 'scheduled') {
        await repo.updateMatch(m.id, {
          home_score: null,
          away_score: null,
          status: 'scheduled',
          // Solo si ya existían: la columna es opcional en la BD
          ...(m.home_penalties != null || m.away_penalties != null
            ? { home_penalties: null, away_penalties: null }
            : {}),
        });
        resetCount++;
      }
    }

    // Los goleadores y tarjetas pertenecen a los marcadores que se acaban de borrar
    if (await repo.supportsMatchEvents()) {
      const events = await repo.listMatchEvents(tournament.id);
      await Promise.all(events.map((e) => repo.deleteMatchEvent(e.id)));
    }

    res.json({ resetCount });
  } catch (err) {
    next(err);
  }
});

// Repartir equipos automáticamente en los grupos configurados (Grupo A, Grupo B, ...)
router.post('/:id/auto-assign-groups', async (req, res, next) => {
  try {
    const tournament = await repo.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const teams = await repo.listTeams(tournament.id);
    if (teams.length === 0) {
      return res.status(400).json({ error: 'No hay equipos inscritos en este torneo.' });
    }

    const numGroups = Math.max(1, tournament.num_groups || 2);
    const letters = 'ABCDEFGHIJKLMNOP';
    const shuffle = Boolean(req.body?.shuffle);
    const ordered = [...teams];
    if (shuffle) {
      for (let i = ordered.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
      }
    }

    const updated = [];
    for (let i = 0; i < ordered.length; i++) {
      const groupLabel = `Grupo ${letters[i % numGroups]}`;
      const u = await repo.updateTeam(ordered[i].id, { group_name: groupLabel });
      if (u) updated.push(u);
    }

    res.json({ count: updated.length, teams: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
