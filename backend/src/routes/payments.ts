import { Router } from 'express';
import { z } from 'zod';
import { repo } from '../db';
import { PaymentStatus, TeamPaymentSummary } from '../types';

const router = Router();

const createPaymentSchema = z.object({
  tournament_id: z.string().min(1, 'Torneo requerido'),
  team_id: z.string().min(1, 'Equipo requerido'),
  amount: z.number().positive('El monto debe ser mayor a 0'),
  payment_method: z.string().min(1).optional().default('Efectivo'),
  paid_at: z.string().optional(),
  notes: z.string().optional().default(''),
});

const createExpenseSchema = z.object({
  tournament_id: z.string().min(1, 'Torneo requerido'),
  description: z.string().trim().min(2, 'Describe el gasto (ej. Pago árbitro)').max(120),
  category: z.string().trim().min(1).max(40).optional().default('Otros'),
  amount: z.number().positive('El monto debe ser mayor a 0'),
  payment_method: z.string().min(1).optional().default('Efectivo'),
  spent_at: z.string().optional(),
  notes: z.string().optional().default(''),
});

function isCashMethod(method: string | null | undefined): boolean {
  return (method || 'Efectivo').toLowerCase().includes('efectivo');
}

router.get('/', async (req, res, next) => {
  try {
    const tournamentId =
      typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    const teamId = typeof req.query.teamId === 'string' ? req.query.teamId : undefined;
    const payments = await repo.listPayments({ tournamentId, teamId });
    res.json(payments);
  } catch (err) {
    next(err);
  }
});

router.get('/summary', async (req, res, next) => {
  try {
    const tournamentId =
      typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    if (!tournamentId) {
      return res.status(400).json({ error: 'El parámetro tournamentId es obligatorio' });
    }

    const tournament = await repo.getTournament(tournamentId);
    if (!tournament) return res.status(404).json({ error: 'Torneo no encontrado' });

    const [teams, payments, expensesEnabled, expenses] = await Promise.all([
      repo.listTeams(tournamentId),
      repo.listPayments({ tournamentId }),
      repo.supportsExpenses().catch(() => false),
      repo.listExpenses(tournamentId).catch(() => []),
    ]);

    const defaultFee = Number(tournament.registration_fee || 0);
    const paymentsByTeam = new Map<string, typeof payments>();
    for (const p of payments) {
      const list = paymentsByTeam.get(p.team_id) || [];
      list.push(p);
      paymentsByTeam.set(p.team_id, list);
    }

    let total_expected = 0;
    let total_collected = 0;
    let total_pending = 0;
    let collected_cash = 0;
    let collected_transfer = 0;
    let paid_count = 0;
    let partial_count = 0;
    let pending_count = 0;

    for (const p of payments) {
      const amt = Number(p.amount);
      if (isCashMethod(p.payment_method)) collected_cash += amt;
      else collected_transfer += amt;
    }

    let total_expenses = 0;
    let expenses_cash = 0;
    let expenses_transfer = 0;
    for (const e of expenses) {
      const amt = Number(e.amount);
      total_expenses += amt;
      if (isCashMethod(e.payment_method)) expenses_cash += amt;
      else expenses_transfer += amt;
    }

    const teamSummaries: TeamPaymentSummary[] = teams.map((team) => {
      const fee =
        team.registration_fee !== null && team.registration_fee !== undefined
          ? Number(team.registration_fee)
          : defaultFee;
      const teamPayments = paymentsByTeam.get(team.id) || [];
      const total_paid = Number(
        teamPayments.reduce((acc, p) => acc + Number(p.amount), 0).toFixed(2)
      );
      const balance = Number(Math.max(0, fee - total_paid).toFixed(2));

      let status: PaymentStatus;
      if (fee <= 0) {
        status = total_paid > 0 ? 'paid' : 'exempt';
        if (status === 'paid') paid_count++;
      } else if (total_paid >= fee) {
        status = 'paid';
        paid_count++;
      } else if (total_paid > 0) {
        status = 'partial';
        partial_count++;
      } else {
        status = 'pending';
        pending_count++;
      }

      total_expected += fee;
      total_collected += total_paid;
      total_pending += balance;

      return {
        team_id: team.id,
        team_name: team.name,
        short_name: team.short_name || team.name.slice(0, 3).toUpperCase(),
        color: team.color,
        group_name: team.group_name,
        fee,
        total_paid,
        balance,
        status,
        payments: teamPayments,
      };
    });

    const net_cash = collected_cash - expenses_cash;
    const net_transfer = collected_transfer - expenses_transfer;
    const net_total = total_collected - total_expenses;

    res.json({
      tournament_id: tournament.id,
      default_fee: defaultFee,
      expenses_enabled: expensesEnabled,
      totals: {
        total_expected: Number(total_expected.toFixed(2)),
        total_collected: Number(total_collected.toFixed(2)),
        total_pending: Number(total_pending.toFixed(2)),
        collected_cash: Number(collected_cash.toFixed(2)),
        collected_transfer: Number(collected_transfer.toFixed(2)),
        total_expenses: Number(total_expenses.toFixed(2)),
        expenses_cash: Number(expenses_cash.toFixed(2)),
        expenses_transfer: Number(expenses_transfer.toFixed(2)),
        net_cash: Number(net_cash.toFixed(2)),
        net_transfer: Number(net_transfer.toFixed(2)),
        net_total: Number(net_total.toFixed(2)),
        paid_count,
        partial_count,
        pending_count,
        teams_count: teams.length,
      },
      teams: teamSummaries,
      expenses,
    });
  } catch (err) {
    next(err);
  }
});

// ---- Gastos del campeonato ----
router.get('/expenses', async (req, res, next) => {
  try {
    const tournamentId =
      typeof req.query.tournamentId === 'string' ? req.query.tournamentId : undefined;
    if (!tournamentId) {
      return res.status(400).json({ error: 'El parámetro tournamentId es obligatorio' });
    }
    const expenses = await repo.listExpenses(tournamentId);
    res.json(expenses);
  } catch (err) {
    next(err);
  }
});

router.post('/expenses', async (req, res, next) => {
  try {
    const parsed = createExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Datos inválidos',
        details: parsed.error.flatten(),
      });
    }
    const created = await repo.createExpense({
      ...parsed.data,
      spent_at: parsed.data.spent_at || new Date().toISOString(),
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/expenses/:id', async (req, res, next) => {
  try {
    const ok = await repo.deleteExpense(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Gasto no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }
    const created = await repo.createPayment({
      ...parsed.data,
      paid_at: parsed.data.paid_at || new Date().toISOString(),
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await repo.deletePayment(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Pago no encontrado' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
