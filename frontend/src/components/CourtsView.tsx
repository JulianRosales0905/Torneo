import React, { useMemo, useState } from 'react';
import { Ban, Clock, Edit3, MapPin, Plus, Power, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { Court, CourtBlackout, Match } from '../types';
import { formatTime12h } from '../utils/formatters';

interface CourtsViewProps {
  courts: Court[];
  blackouts: CourtBlackout[];
  matches: Match[];
  onRefresh: () => Promise<void>;
}

const DAYS_OF_WEEK = [
  { value: 1, label: 'Lunes' },
  { value: 2, label: 'Martes' },
  { value: 3, label: 'Miércoles' },
  { value: 4, label: 'Jueves' },
  { value: 5, label: 'Viernes' },
  { value: 6, label: 'Sábado' },
  { value: 0, label: 'Domingo' },
];

export const CourtsView: React.FC<CourtsViewProps> = ({
  courts,
  blackouts,
  matches,
  onRefresh,
}) => {
  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    location: string;
    surface: string;
    is_active: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  // Blackout modal state
  const [blackoutModal, setBlackoutModal] = useState(false);
  const [bCourtId, setBCourtId] = useState<string>('ALL');
  const [bMode, setBMode] = useState<'everyday' | 'weekday' | 'date'>('everyday');
  const [bDayOfWeek, setBDayOfWeek] = useState<number>(6);
  const [bSpecificDate, setBSpecificDate] = useState<string>('');
  const [bStartTime, setBStartTime] = useState<string>('14:00');
  const [bEndTime, setBEndTime] = useState<string>('16:00');
  const [bReason, setBReason] = useState<string>('');
  const [bError, setBError] = useState<string | null>(null);
  const [bSaving, setBSaving] = useState(false);

  const courtsMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const openNew = () => {
    setEditing({ name: '', location: '', surface: 'Césped sintético', is_active: true });
  };

  const openEdit = (c: Court) => {
    setEditing({
      id: c.id,
      name: c.name,
      location: c.location,
      surface: c.surface,
      is_active: c.is_active,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    try {
      if (editing.id) {
        await api.updateCourt(editing.id, editing);
      } else {
        await api.createCourt(editing);
      }
      setEditing(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: Court) => {
    await api.updateCourt(c.id, { is_active: !c.is_active });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar esta cancha? Los partidos asignados quedarán sin cancha.')) return;
    await api.deleteCourt(id);
    await onRefresh();
  };

  const openNewBlackout = () => {
    setBCourtId('ALL');
    setBMode('everyday');
    setBDayOfWeek(6);
    setBSpecificDate('');
    setBStartTime('14:00');
    setBEndTime('16:00');
    setBReason('');
    setBError(null);
    setBlackoutModal(true);
  };

  const handleSaveBlackout = async (e: React.FormEvent) => {
    e.preventDefault();
    setBError(null);
    if (bStartTime >= bEndTime) {
      setBError('La hora de fin debe ser mayor a la hora de inicio.');
      return;
    }
    if (bMode === 'date' && !bSpecificDate) {
      setBError('Selecciona una fecha específica.');
      return;
    }

    setBSaving(true);
    try {
      await api.createCourtBlackout({
        court_id: bCourtId === 'ALL' ? null : bCourtId,
        day_of_week: bMode === 'weekday' ? bDayOfWeek : null,
        specific_date: bMode === 'date' ? bSpecificDate : null,
        start_time: bStartTime,
        end_time: bEndTime,
        reason: bReason.trim(),
      });
      setBlackoutModal(false);
      await onRefresh();
    } catch (err) {
      setBError(err instanceof Error ? err.message : 'Error al guardar el bloqueo');
    } finally {
      setBSaving(false);
    }
  };

  const handleDeleteBlackout = async (id: string) => {
    if (!confirm('¿Eliminar este bloqueo de horario?')) return;
    await api.deleteCourtBlackout(id);
    await onRefresh();
  };

  const formatScheduleLabel = (b: CourtBlackout) => {
    if (b.specific_date) return `Fecha: ${b.specific_date}`;
    if (b.day_of_week !== null && b.day_of_week !== undefined) {
      return `Todos los ${DAYS_OF_WEEK.find((d) => d.value === b.day_of_week)?.label || ''}`;
    }
    return 'Todos los días';
  };

  return (
    <div className="space-y-8">
      {/* Courts Section */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-display tracking-wider text-white">Gestión de Canchas</h2>
            <p className="text-sm text-slate-400">
              Administra las canchas disponibles, superficie y horarios en los que no están disponibles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={openNewBlackout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-medium cursor-pointer"
            >
              <Ban className="w-4 h-4 text-rose-400" />
              Bloquear Horario
            </button>
            <button
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Cancha
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {courts.map((c) => {
            const scheduledCount = matches.filter(
              (m) => m.court_id === c.id && m.status !== 'finished'
            ).length;
            const totalCount = matches.filter((m) => m.court_id === c.id).length;
            const courtBlackoutCount = blackouts.filter(
              (b) => b.court_id === c.id || b.court_id === null
            ).length;

            return (
              <div
                key={c.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">{c.name}</h3>
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                        c.is_active
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-700/60 text-slate-400'
                      }`}
                    >
                      {c.is_active ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-slate-500" />
                    {c.location || 'Sin ubicación'}
                  </p>
                  <div className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between">
                    <span>
                      Superficie: <strong className="text-slate-200">{c.surface}</strong>
                    </span>
                    {courtBlackoutCount > 0 && (
                      <span className="text-rose-400 font-medium">
                        {courtBlackoutCount} {courtBlackoutCount === 1 ? 'bloqueo' : 'bloqueos'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
                  <div className="text-xs text-slate-400">
                    <strong className="text-slate-200">{scheduledCount}</strong> pendientes ·{' '}
                    {totalCount} en total
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleToggleActive(c)}
                      title={c.is_active ? 'Desactivar cancha' : 'Activar cancha'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openEdit(c)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Court Blackouts / Unavailable Hours Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white flex items-center gap-2">
              <Ban className="w-4 h-4 text-rose-400" />
              Horarios No Disponibles (Bloqueos)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              El generador de cruces saltará automáticamente estos horarios y el editor te avisará si intentas programar un partido aquí.
            </p>
          </div>
          <button
            onClick={openNewBlackout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar Bloqueo
          </button>
        </div>

        {blackouts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No hay horarios bloqueados. Todas las canchas activas están disponibles en cualquier horario.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {blackouts.map((b) => {
              const courtName =
                b.court_id === null
                  ? 'Todas las canchas (ninguna disponible)'
                  : courtsMap.get(b.court_id)?.name || 'Cancha eliminada';
              return (
                <div
                  key={b.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          b.court_id === null
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {courtName}
                      </span>
                      <span className="text-xs text-slate-300 flex items-center gap-1 font-medium">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        {formatTime12h(b.start_time)} – {formatTime12h(b.end_time)}
                      </span>
                      <span className="text-xs text-slate-400">· {formatScheduleLabel(b)}</span>
                    </div>
                    {b.reason && <p className="text-xs text-slate-400">Motivo: {b.reason}</p>}
                  </div>

                  <button
                    onClick={() => handleDeleteBlackout(b.id)}
                    title="Eliminar bloqueo"
                    className="self-end sm:self-center p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Court Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white">
                {editing.id ? 'Editar Cancha' : 'Nueva Cancha'}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Nombre *</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Ej: Cancha 1 - Principal"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Ubicación / Sede
                </label>
                <input
                  value={editing.location}
                  onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                  placeholder="Ej: Complejo Norte"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Superficie / Tipo
                </label>
                <input
                  value={editing.surface}
                  onChange={(e) => setEditing({ ...editing, surface: e.target.value })}
                  placeholder="Ej: Césped sintético F7, Piso Futsal"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_active}
                  onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })}
                />
                Cancha activa y disponible
              </label>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Blackout Modal */}
      {blackoutModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-400" />
                Bloquear Horario de Cancha
              </h3>
              <button
                onClick={() => setBlackoutModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveBlackout} className="p-6 space-y-4">
              {bError && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm px-3.5 py-2.5 rounded-lg">
                  {bError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  ¿Qué cancha no estará disponible?
                </label>
                <select
                  value={bCourtId}
                  onChange={(e) => setBCourtId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                >
                  <option value="ALL">Todas las canchas (ninguna disponible)</option>
                  {courts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  ¿Cuándo aplica este bloqueo?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['everyday', 'Todos los días'],
                      ['weekday', 'Día semana'],
                      ['date', 'Fecha puntual'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      type="button"
                      key={val}
                      onClick={() => setBMode(val)}
                      className={`px-2 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        bMode === val
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {bMode === 'weekday' && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Día de la semana
                  </label>
                  <select
                    value={bDayOfWeek}
                    onChange={(e) => setBDayOfWeek(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {bMode === 'date' && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Fecha exacta
                  </label>
                  <input
                    type="date"
                    required
                    value={bSpecificDate}
                    onChange={(e) => setBSpecificDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Hora inicio *
                  </label>
                  <input
                    type="time"
                    required
                    value={bStartTime}
                    onChange={(e) => setBStartTime(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Hora fin *
                  </label>
                  <input
                    type="time"
                    required
                    value={bEndTime}
                    onChange={(e) => setBEndTime(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Motivo (opcional)
                </label>
                <input
                  type="text"
                  value={bReason}
                  onChange={(e) => setBReason(e.target.value)}
                  placeholder="Ej: Mantenimiento, Alquiler externo, Escuela infantil..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBlackoutModal(false)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={bSaving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {bSaving ? 'Guardando...' : 'Guardar Bloqueo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
