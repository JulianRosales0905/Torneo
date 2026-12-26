import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';

const router = Router();

const scheduleRuleSchema = z.object({
  day_of_week: z.number().int().min(0).max(6).nullable().default(null),
  specific_date: z.string().nullable().optional().default(null),
  preference: z.enum(['from', 'until', 'between', 'exact', 'unavailable', 'afternoon', 'night']),
  time_limit: z
    .string()
    .regex(/^(\d{2}:\d{2})?$/, 'Formato de hora inválido (HH:MM)')
    .default(''),
  end_time: z
    .string()
    .regex(/^(\d{2}:\d{2})?$/, 'Formato de hora inválido (HH:MM)')
    .nullable()
    .optional()
    .default(null),
});

const createTeamSchema = z.object({
  tournament_id: z.string().min(1, 'Debes indicar el torneo'),
  name: z.string().min(2, 'El nombre del equipo es obligatorio'),
  short_name: z.string().max(6).optional().default(''),
  group_name: z.string().nullable().optional().default(null),
  color: z.string().optional().default('#10b981'),
  registration_fee: z.number().min(0).nullable().optional().default(null),
  time_preference: z.enum(['any', 'afternoon', 'night']).optional().default('any'),
  time_limit: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Formato de hora inválido (HH:MM)')
    .nullable()
    .optional()
    .default(null),
  schedule_rules: z.array(scheduleRuleSchema).optional().default([]),
});

const updateTeamSchema = createTeamSchema.omit({ tournament_id: true }).partial();

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    const teams = await repo.listTeams(tournamentId);
    res.json(teams);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const payload = {
      ...parsed.data,
      short_name: parsed.data.short_name || parsed.data.name.slice(0, 3).toUpperCase(),
      group_name: parsed.data.group_name?.trim() || null,
      time_limit: parsed.data.time_preference === 'any' ? null : parsed.data.time_limit || null,
    };
    const created = await repo.createTeam(payload);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = updateTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const payload = {
      ...parsed.data,
      ...(parsed.data.group_name !== undefined
        ? { group_name: parsed.data.group_name?.trim() || null }
        : {}),
      ...(parsed.data.time_preference === 'any' ? { time_limit: null } : {}),
    };
    const updated = await repo.updateTeam(req.params.id, payload);
    if (!updated) return res.status(404).json({ error: 'Equipo no encontrado' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteTeam(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Equipo no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
