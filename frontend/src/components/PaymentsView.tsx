import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Plus,
  Receipt,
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

const PAYMENT_METHODS = ['Efectivo', 'Transferencia', 'Yape / Plin / Nequi', 'Tarjeta', 'Otro'];

function formatMoney(n: number): string {
  return `$${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  tournament,
  summary,
  onRefresh,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | PaymentStatus>('all');
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [modalTeam, setModalTeam] = useState<TeamPaymentSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Efectivo');
  const [paidAt, setPaidAt] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quick tournament fee editor
  const [editingFee, setEditingFee] = useState(false);
  const [feeDraft, setFeeDraft] = useState(String(tournament.registration_fee || 0));

  const teamsList = summary?.teams || [];
  const totals = summary?.totals || {
    total_expected: 0,
    total_collected: 0,
    total_pending: 0,
    paid_count: 0,
    partial_count: 0,
    pending_count: 0,
    teams_count: 0,
  };

  const filteredTeams = useMemo(() => {
    if (filterStatus === 'all') return teamsList;
    return teamsList.filter((t) => t.status === filterStatus);
  }, [teamsList, filterStatus]);

  const openPaymentModal = (team: TeamPaymentSummary) => {
    setModalTeam(team);
    setAmount(team.balance > 0 ? String(team.balance) : '');
    setMethod('Efectivo');
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    setPaidAt(
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`
    );
    setNotes('');
    setError(null);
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

  const handleDeletePayment = async (paymentId: string) => {
    if (!confirm('¿Eliminar este abono del historial?')) return;
    await api.deletePayment(paymentId);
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
          <h2 className="text-3xl font-display tracking-wider text-white">Inscripciones y Pagos</h2>
          <p className="text-sm text-slate-400">
            Controla qué equipos ya pagaron, registra abonos parciales y consulta el historial de pagos.
          </p>
        </div>

        {/* Tournament default registration fee quick editor */}
        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5">
          <span className="text-xs text-slate-400">Inscripción del torneo:</span>
          {editingFee ? (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="0.01"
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
              <strong className="text-sm text-emerald-400">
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

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-400 text-sm">
            <span>Total Esperado</span>
            <Receipt className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">
            {formatMoney(totals.total_expected)}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-400 text-sm">
            <span>Total Recaudado</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 mt-2">
            {formatMoney(totals.total_collected)}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-400 text-sm">
            <span>Saldo Pendiente</span>
            <DollarSign className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-400 mt-2">
            {formatMoney(totals.total_pending)}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-400 text-sm">
            <span>Equipos al día</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">
            {totals.paid_count}{' '}
            <span className="text-base font-normal text-slate-500">/ {totals.teams_count}</span>
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {totals.partial_count} parciales · {totals.pending_count} pendientes
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', 'Todos'],
            ['paid', 'Pagados'],
            ['partial', 'Abono parcial'],
            ['pending', 'Pendientes'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilterStatus(key)}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              filterStatus === key
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Team Payments List */}
      {filteredTeams.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
          No hay equipos para mostrar con este filtro.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTeams.map((team) => {
            const isExpanded = expandedTeamId === team.team_id;
            const pct =
              team.fee > 0 ? Math.min(100, Math.round((team.total_paid / team.fee) * 100)) : 100;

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
                        Cuota: <strong className="text-slate-200">{formatMoney(team.fee)}</strong>
                      </span>
                      <span className="text-slate-400">
                        Abonado:{' '}
                        <strong className="text-emerald-400">{formatMoney(team.total_paid)}</strong>
                      </span>
                      <span className="text-slate-400">
                        Saldo:{' '}
                        <strong
                          className={team.balance > 0 ? 'text-rose-400' : 'text-emerald-400'}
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
                        style={{ width: `${team.fee > 0 ? pct : team.total_paid > 0 ? 100 : 0}%` }}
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
                                  <span className="font-semibold text-emerald-400">
                                    +{formatMoney(p.amount)}
                                  </span>
                                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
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
                  <div className="font-semibold text-slate-200 mt-0.5">
                    {formatMoney(modalTeam.fee)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Abonado</div>
                  <div className="font-semibold text-emerald-400 mt-0.5">
                    {formatMoney(modalTeam.total_paid)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Falta</div>
                  <div className="font-semibold text-rose-400 mt-0.5">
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
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ej: 50.00"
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
                  placeholder="Ej: Primer abono, transferencia #1234..."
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
    </div>
  );
};
