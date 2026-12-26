import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';

const router = Router();

const createCourtSchema = z.object({
  name: z.string().min(2, 'El nombre de la cancha es obligatorio'),
  location: z.string().optional().default(''),
  surface: z.string().optional().default('Césped sintético'),
  is_active: z.boolean().optional().default(true),
});

const updateCourtSchema = createCourtSchema.partial();

const createBlackoutSchema = z.object({
  court_id: z.string().nullable().optional().default(null),
  day_of_week: z.number().int().min(0).max(6).nullable().optional().default(null),
  specific_date: z.string().nullable().optional().default(null),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Formato de hora inválido (HH:MM)'),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, 'Formato de hora inválido (HH:MM)'),
  reason: z.string().optional().default(''),
});

// ---- Court Blackouts (Horarios no disponibles) ----
router.get('/blackouts', async (req, res, next) => {
  try {
    const courtId = typeof req.query.courtId === 'string' ? req.query.courtId : undefined;
    const blackouts = await repo.listCourtBlackouts(courtId);
    res.json(blackouts);
  } catch (err) {
    next(err);
  }
});

router.post('/blackouts', async (req, res, next) => {
  try {
    const parsed = createBlackoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    if (parsed.data.start_time >= parsed.data.end_time) {
      return res.status(400).json({ error: 'La hora de fin debe ser mayor a la hora de inicio.' });
    }
    const created = await repo.createCourtBlackout({
      ...parsed.data,
      specific_date: parsed.data.specific_date?.trim() || null,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/blackouts/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteCourtBlackout(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Bloqueo no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

router.get('/', async (_req, res, next) => {
  try {
    const courts = await repo.listCourts();
    res.json(courts);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createCourtSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const created = await repo.createCourt(parsed.data);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = updateCourtSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const updated = await repo.updateCourt(req.params.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Cancha no encontrada' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteCourt(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Cancha no encontrada' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
