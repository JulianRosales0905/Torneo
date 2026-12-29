import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Plus,
  Receipt,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  PaymentsSummaryResponse,
  PaymentStatus,
  TeamPaymentSummary,
  Tournament,
} from '../types';
import { formatDateTime } from '../utils/formatters';

interface PaymentsViewProps {
  tournament: Tournament;
  summary: PaymentsSummaryResponse | null;
  onRefresh: () => Promise<void>;
}

const PAYMENT_METHODS = ['Efectivo', 'Nequi / Transferencia', 'Transferencia', 'Otro'];
const EXPENSE_METHODS = ['Efectivo', 'Nequi / Transferencia'];
const EXPENSE_CATEGORIES = [
  'Árbitro',
  'Copias / Papelería',
  'Cancha',
  'Premios',
  'Hidratación',
  'Otros',
];

function formatMoney(n: number): string {
  const isWhole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString('es-CO', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  })}`;
}

function nowDateTimeLocal(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

function isCashMethod(method: string | null | undefined): boolean {
  return (method || 'Efectivo').toLowerCase().includes('efectivo');
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  tournament,
  summary,
  onRefresh,
}) => {
  const [section, setSection] = useState<'inscriptions' | 'expenses'>('inscriptions');
  const [filterStatus, setFilterStatus] = useState<'all' | PaymentStatus>('all');
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  // Payment modal state
  const [modalTeam, setModalTeam] = useState<TeamPaymentSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Efectivo');
  const [paidAt, setPaidAt] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Expense modal state
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expDesc, setExpDesc] = useState('');
  const [expCategory, setExpCategory] = useState('Árbitro');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState('Efectivo');
  const [expDate, setExpDate] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);

  // Quick tournament fee editor
  const [editingFee, setEditingFee] = useState(false);
  const [feeDraft, setFeeDraft] = useState(String(tournament.registration_fee || 0));

  const teamsList = summary?.teams || [];
  const expensesList = summary?.expenses || [];
  const expensesEnabled = summary?.expenses_enabled !== false;

  // Fallback calculation on client in case backend is still restarting with old payload
  const fallbackCash = useMemo(
    () =>
      teamsList.reduce(
        (sum, t) =>
          sum +
          t.payments
            .filter((p) => isCashMethod(p.payment_method))
            .reduce((a, p) => a + Number(p.amount), 0),
        0
      ),
    [teamsList]
  );
  const fallbackTransfer = useMemo(
    () =>
      teamsList.reduce(
        (sum, t) =>
          sum +
          t.payments
            .filter((p) => !isCashMethod(p.payment_method))
            .reduce((a, p) => a + Number(p.amount), 0),
        0
      ),
    [teamsList]
  );

  const totals = summary?.totals || {
    total_expected: 0,
    total_collected: 0,
    total_pending: 0,
    paid_count: 0,
    partial_count: 0,
    pending_count: 0,
    teams_count: 0,
  };

  const collectedCash = totals.collected_cash ?? fallbackCash;
  const collectedTransfer = totals.collected_transfer ?? fallbackTransfer;
  const totalExpenses = totals.total_expenses ?? 0;
  const expensesCash = totals.expenses_cash ?? 0;
  const expensesTransfer = totals.expenses_transfer ?? 0;
  const netCash = totals.net_cash ?? collectedCash - expensesCash;
  const netTransfer = totals.net_transfer ?? collectedTransfer - expensesTransfer;
  const netTotal = totals.net_total ?? totals.total_collected - totalExpenses;

  const filteredTeams = useMemo(() => {
    if (filterStatus === 'all') return teamsList;
    return teamsList.filter((t) => t.status === filterStatus);
  }, [teamsList, filterStatus]);

  const openPaymentModal = (team: TeamPaymentSummary) => {
    setModalTeam(team);
    setAmount(team.balance > 0 ? String(team.balance) : '');
    setMethod('Efectivo');
    setPaidAt(nowDateTimeLocal());
    setNotes('');
    setError(null);
  };

  const openExpenseModal = () => {
    setExpDesc('');
    setExpCategory('Árbitro');
    setExpAmount('');
    setExpMethod('Efectivo');
    setExpDate(nowDateTimeLocal());
    setExpNotes('');
    setExpenseError(null);
    setShowExpenseModal(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTeam) return;
    const numericAmount = Number(amount);
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError('Ingresa un monto mayor a 0.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.createPayment({
        tournament_id: tournament.id,
        team_id: modalTeam.team_id,
        amount: numericAmount,
        payment_method: method,
        paid_at: paidAt ? new Date(paidAt).toISOString() : new Date().toISOString(),
        notes: notes.trim(),
      });
      setModalTeam(null);
      setExpandedTeamId(modalTeam.team_id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar el pago');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(expAmount);
    if (expDesc.trim().length < 2) {
      setExpenseError('Escribe una descripción del gasto (ej. Pago árbitro).');
      return;
    }
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setExpenseError('Ingresa un monto mayor a 0.');
      return;
    }

    setSavingExpense(true);
    setExpenseError(null);
    try {
      await api.createExpense({
        tournament_id: tournament.id,
        description: expDesc.trim(),
        category: expCategory,
        amount: numericAmount,
        payment_method: expMethod,
        spent_at: expDate ? new Date(expDate).toISOString() : new Date().toISOString(),
        notes: expNotes.trim(),
      });
      setShowExpenseModal(false);
      setSection('expenses');
      await onRefresh();
    } catch (err) {
      setExpenseError(
        err instanceof Error
          ? err.message
          : 'Error al guardar el gasto. Verifica que la migración de gastos esté ejecutada.'
      );
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!confirm('¿Eliminar este abono del historial?')) return;
    await api.deletePayment(paymentId);
    await onRefresh();
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!confirm('¿Eliminar este gasto del campeonato?')) return;
    await api.deleteExpense(expenseId);
    await onRefresh();
  };

  const handleSaveDefaultFee = async () => {
    const val = Math.max(0, Number(feeDraft) || 0);
    await api.updateTournament(tournament.id, { registration_fee: val });
    setEditingFee(false);
    await onRefresh();
  };

  const statusBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Pagado
          </span>
        );
      case 'partial':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300">
            <Clock className="w-3.5 h-3.5" />
            Abono parcial
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-400">
            Pendiente
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-400">
            Sin cuota
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">
            Caja, Pagos y Gastos
          </h2>
          <p className="text-sm text-slate-400">
            Controla inscripciones, dinero en Efectivo vs Nequi/Transferencia y gastos del
            campeonato.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openExpenseModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold shadow cursor-pointer"
          >
            <ArrowDownCircle className="w-4 h-4" />
            Registrar Gasto
          </button>

          {/* Tournament default registration fee quick editor */}
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2">
            <span className="text-xs text-slate-400">Inscripción:</span>
            {editingFee ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="100"
                  value={feeDraft}
                  onChange={(e) => setFeeDraft(e.target.value)}
                  className="w-24 bg-slate-950 border border-emerald-500 rounded px-2 py-1 text-sm text-white"
                />
                <button
                  onClick={handleSaveDefaultFee}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                >
                  Guardar
                </button>
                <button
                  onClick={() => setEditingFee(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <strong className="text-sm text-emerald-400 tabular-nums">
                  {formatMoney(Number(tournament.registration_fee || 0))}
                </strong>
                <button
                  onClick={() => {
                    setFeeDraft(String(tournament.registration_fee || 0));
                    setEditingFee(true);
                  }}
                  className="text-xs text-sky-400 hover:text-sky-300 underline cursor-pointer"
                >
                  Cambiar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Caja del Campeonato: Efectivo vs Nequi/Transferencia + Gastos + Saldo Neto */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-slate-900 border border-emerald-500/35 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>Disponible en Efectivo</span>
            <Banknote className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 tabular-nums">
            {formatMoney(netCash)}
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            Ingresos {formatMoney(collectedCash)} − Gastos {formatMoney(expensesCash)}
          </p>
        </div>

        <div className="bg-slate-900 border border-sky-500/35 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>Disponible en Nequi / Transf.</span>
            <Smartphone className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-sky-400 tabular-nums">
            {formatMoney(netTransfer)}
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            Ingresos {formatMoney(collectedTransfer)} − Gastos {formatMoney(expensesTransfer)}
          </p>
        </div>

        <div className="bg-slate-900 border border-rose-500/30 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>Total Gastos</span>
            <ArrowDownCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-400 tabular-nums">
            {formatMoney(totalExpenses)}
          </p>
          <p className="text-[11px] text-slate-400">
            {expensesList.length}{' '}
            {expensesList.length === 1 ? 'gasto registrado' : 'gastos registrados'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
            <span>Total Libre en Caja</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white tabular-nums">{formatMoney(netTotal)}</p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            Recaudado {formatMoney(totals.total_collected)} · Por cobrar{' '}
            {formatMoney(totals.total_pending)}
          </p>
        </div>
      </div>

      {/* Summary strip for inscriptions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-slate-400">Esperado</span>
          <strong className="text-slate-100 tabular-nums">
            {formatMoney(totals.total_expected)}
          </strong>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-slate-400">Recaudado</span>
          <strong className="text-emerald-400 tabular-nums">
            {formatMoney(totals.total_collected)}
          </strong>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-slate-400">Por cobrar</span>
          <strong className="text-rose-400 tabular-nums">
            {formatMoney(totals.total_pending)}
          </strong>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-slate-400">Equipos al día</span>
          <strong className="text-white tabular-nums">
            {totals.paid_count} / {totals.teams_count}
          </strong>
        </div>
      </div>

      {/* Section Switcher: Inscripciones vs Gastos */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('inscriptions')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              section === 'inscriptions'
                ? 'bg-emerald-600 text-white shadow'
                : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            <Receipt className="w-4 h-4" />
            Inscripciones ({teamsList.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('expenses')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              section === 'expenses'
                ? 'bg-rose-600 text-white shadow'
                : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            Gastos del Campeonato ({expensesList.length})
          </button>
        </div>

        {section === 'inscriptions' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Todos'],
                ['paid', 'Pagados'],
                ['partial', 'Parcial'],
                ['pending', 'Pendientes'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilterStatus(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  filterStatus === key
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SECTION 1: INSCRIPTIONS */}
      {section === 'inscriptions' && (
        <>
          {filteredTeams.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
              No hay equipos para mostrar con este filtro.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTeams.map((team) => {
                const isExpanded = expandedTeamId === team.team_id;
                const pct =
                  team.fee > 0
                    ? Math.min(100, Math.round((team.total_paid / team.fee) * 100))
                    : 100;

                return (
                  <div
                    key={team.team_id}
                    className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
                  >
                    <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Team info */}
                      <div className="flex items-center gap-3 min-w-0 lg:w-64">
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-xs text-white shrink-0"
                          style={{ backgroundColor: team.color }}
                        >
                          {team.short_name}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">{team.team_name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            {statusBadge(team.status)}
                            <span className="text-xs text-slate-500">
                              {team.payments.length}{' '}
                              {team.payments.length === 1 ? 'pago' : 'pagos'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Amounts & Progress Bar */}
                      <div className="flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                          <span className="text-slate-400">
                            Cuota:{' '}
                            <strong className="text-slate-200 tabular-nums">
                              {formatMoney(team.fee)}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            Abonado:{' '}
                            <strong className="text-emerald-400 tabular-nums">
                              {formatMoney(team.total_paid)}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            Saldo:{' '}
                            <strong
                              className={`tabular-nums ${
                                team.balance > 0 ? 'text-rose-400' : 'text-emerald-400'
                              }`}
                            >
                              {formatMoney(team.balance)}
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                          <div
                            className={`h-full transition-all ${
                              team.status === 'paid'
                                ? 'bg-emerald-500'
                                : team.status === 'partial'
                                  ? 'bg-amber-400'
                                  : 'bg-slate-700'
                            }`}
                            style={{
                              width: `${team.fee > 0 ? pct : team.total_paid > 0 ? 100 : 0}%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <button
                          onClick={() => openPaymentModal(team)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Registrar Abono
                        </button>
                        <button
                          onClick={() => setExpandedTeamId(isExpanded ? null : team.team_id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                        >
                          Historial
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Payment History */}
                    {isExpanded && (
                      <div className="border-t border-slate-800 bg-slate-950/60 px-5 py-4">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                          Historial de abonos de {team.team_name}
                        </h4>
                        {team.payments.length === 0 ? (
                          <p className="text-sm text-slate-500">
                            Este equipo aún no ha registrado ningún pago o abono.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-800/70">
                            {team.payments.map((p, idx) => (
                              <div
                                key={p.id}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                              >
                                <div className="flex items-center gap-3">
                                  <span className="text-xs font-mono text-slate-500">
                                    #{team.payments.length - idx}
                                  </span>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold text-emerald-400 tabular-nums">
                                        +{formatMoney(p.amount)}
                                      </span>
                                      <span
                                        className={`text-xs px-2 py-0.5 rounded font-medium ${
                                          isCashMethod(p.payment_method)
                                            ? 'bg-emerald-500/15 text-emerald-300'
                                            : 'bg-sky-500/15 text-sky-300'
                                        }`}
                                      >
                                        {p.payment_method}
                                      </span>
                                    </div>
                                    {p.notes && (
                                      <p className="text-xs text-slate-400 mt-0.5">{p.notes}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3 self-end sm:self-center">
                                  <span className="text-xs text-slate-400">
                                    {formatDateTime(p.paid_at)}
                                  </span>
                                  <button
                                    onClick={() => handleDeletePayment(p.id)}
                                    title="Eliminar pago"
                                    className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SECTION 2: EXPENSES */}
      {section === 'expenses' && (
        <div className="space-y-4">
          {!expensesEnabled && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-200">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Falta activar la tabla de gastos en Supabase</p>
                <p className="text-slate-300 mt-0.5">
                  Ejecuta el archivo <code className="text-amber-300">supabase/migration_expenses.sql</code> en el
                  SQL Editor de Supabase para poder guardar gastos del campeonato.
                </p>
              </div>
            </div>
          )}

          {expensesList.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
              <DollarSign className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-slate-300 font-medium">
                Aún no hay gastos registrados en este campeonato.
              </p>
              <p className="text-xs text-slate-400">
                Aquí puedes anotar pagos de árbitro, copias, premios, hidratación o cualquier
                gasto, y el sistema descontará automáticamente de Efectivo o Nequi.
              </p>
              <button
                type="button"
                onClick={openExpenseModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Registrar primer gasto
              </button>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
              {expensesList.map((exp) => (
                <div
                  key={exp.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-sm">{exp.description}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {exp.category}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          isCashMethod(exp.payment_method)
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {exp.payment_method}
                      </span>
                    </div>
                    {exp.notes && <p className="text-xs text-slate-400">{exp.notes}</p>}
                    <p className="text-[11px] text-slate-500">{formatDateTime(exp.spent_at)}</p>
                  </div>

                  <div className="flex items-center justify-end gap-3 shrink-0">
                    <span className="text-base font-bold text-rose-400 tabular-nums">
                      -{formatMoney(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id)}
                      title="Eliminar gasto"
                      className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Register Payment Modal */}
      {modalTeam && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-semibold text-white">Registrar Pago / Abono</h3>
                <p className="text-xs text-slate-400">{modalTeam.team_name}</p>
              </div>
              <button
                onClick={() => setModalTeam(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="p-6 space-y-4">
              {error && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm px-3.5 py-2.5 rounded-lg">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-center bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs">
                <div>
                  <div className="text-slate-500">Cuota</div>
                  <div className="font-semibold text-slate-200 mt-0.5 tabular-nums">
                    {formatMoney(modalTeam.fee)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Abonado</div>
                  <div className="font-semibold text-emerald-400 mt-0.5 tabular-nums">
                    {formatMoney(modalTeam.total_paid)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Falta</div>
                  <div className="font-semibold text-rose-400 mt-0.5 tabular-nums">
                    {formatMoney(modalTeam.balance)}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-400">Monto a abonar *</label>
                  {modalTeam.balance > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmount(String(modalTeam.balance))}
                      className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      Completar saldo ({formatMoney(modalTeam.balance)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ej: 150000"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Método de pago
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Fecha del pago
                  </label>
                  <input
                    type="datetime-local"
                    value={paidAt}
                    onChange={(e) => setPaidAt(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Nota / Comprobante (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej: Primer abono, Nequi #1234..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalTeam(null)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar Pago'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Expense Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-semibold text-white">Registrar Gasto</h3>
                <p className="text-xs text-slate-400">
                  Se descontará automáticamente de Efectivo o Nequi
                </p>
              </div>
              <button
                onClick={() => setShowExpenseModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
              {expenseError && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm px-3.5 py-2.5 rounded-lg">
                  {expenseError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Concepto del gasto *
                </label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Ej: Pago árbitro, Copias planillas..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Monto *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="Ej: 80000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Categoría
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    ¿De dónde salió?
                  </label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {EXPENSE_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Fecha</label>
                  <input
                    type="datetime-local"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Nota adicional (opcional)
                </label>
                <input
                  type="text"
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  placeholder="Ej: 4 partidos del sábado, papelería..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                >
                  {savingExpense ? 'Guardando...' : 'Guardar Gasto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
