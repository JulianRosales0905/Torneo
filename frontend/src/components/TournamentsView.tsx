import React, { useState } from 'react';
import { CheckCircle2, Edit3, Plus, Trash2, Trophy, X } from 'lucide-react';
import { api } from '../api/client';
import { Tournament, TournamentFormat, TournamentStatus } from '../types';
import { FORMAT_LABELS } from '../utils/formatters';

interface TournamentsViewProps {
  tournaments: Tournament[];
  selectedTournamentId: string | null;
  onSelect: (id: string) => void;
  onRefresh: () => Promise<void>;
}

export const TournamentsView: React.FC<TournamentsViewProps> = ({
  tournaments,
  selectedTournamentId,
  onSelect,
  onRefresh,
}) => {
  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    sport: string;
    format: TournamentFormat;
    points_win: number;
    points_draw: number;
    points_loss: number;
    match_duration_minutes: number;
    registration_fee: number;
    num_groups: number;
    teams_per_group: number;
    qualifiers_per_group: number;
    playoff_single_leg: boolean;
    status: TournamentStatus;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openNew = () => {
    setError(null);
    setEditing({
      name: '',
      sport: 'futbol',
      format: 'league',
      points_win: 3,
      points_draw: 1,
      points_loss: 0,
      match_duration_minutes: 60,
      registration_fee: 0,
      num_groups: 2,
      teams_per_group: 4,
      qualifiers_per_group: 2,
      playoff_single_leg: true,
      status: 'active',
    });
  };

  const openEdit = (t: Tournament) => {
    setError(null);
    setEditing({
      id: t.id,
      name: t.name,
      sport: t.sport,
      format: t.format,
      points_win: t.points_win,
      points_draw: t.points_draw,
      points_loss: t.points_loss,
      match_duration_minutes: t.match_duration_minutes,
      registration_fee: Number(t.registration_fee || 0),
      num_groups: t.num_groups || 2,
      teams_per_group: t.teams_per_group || 4,
      qualifiers_per_group: t.qualifiers_per_group || 2,
      playoff_single_leg: t.playoff_single_leg ?? true,
      status: t.status,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (editing.id) {
        await api.updateTournament(editing.id, editing);
      } else {
        const created = await api.createTournament(editing);
        onSelect(created.id);
      }
      setEditing(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el torneo');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este torneo junto con todos sus equipos y partidos?')) return;
    await api.deleteTournament(id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">Torneos y Configuración</h2>
          <p className="text-sm text-slate-400">
            Crea múltiples torneos eligiendo formato (Liga, Grupos + Playoffs o Eliminación directa) y sistema de puntos.
          </p>
        </div>
        <button
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nuevo Torneo
        </button>
      </div>

      {tournaments.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto">
            <Trophy className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-white">Tu base de datos está lista</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Todavía no hay torneos registrados en Supabase. Crea tu primer torneo para empezar a inscribir equipos, programar canchas y generar cruces.
          </p>
          <button
            onClick={openNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Crear mi primer torneo
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tournaments.map((t) => {
          const isSelected = t.id === selectedTournamentId;
          return (
            <div
              key={t.id}
              className={`bg-slate-900 border rounded-xl p-5 space-y-4 transition-colors ${
                isSelected ? 'border-emerald-500/70 ring-1 ring-emerald-500/30' : 'border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white text-lg">{t.name}</h3>
                    <p className="text-xs text-slate-400">{FORMAT_LABELS[t.format]}</p>
                  </div>
                </div>
                {isSelected && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Activo
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-300 bg-slate-950/70 border border-slate-800 rounded-lg p-3">
                <div>Puntos: <strong>{t.points_win}G / {t.points_draw}E / {t.points_loss}P</strong></div>
                <div>Duración: <strong>{t.match_duration_minutes} min</strong></div>
                <div>Inscripción: <strong className="text-emerald-400">${Number(t.registration_fee || 0).toFixed(2)}</strong></div>
                {t.format === 'groups_playoffs' && (
                  <div className="sm:col-span-3 pt-2 mt-1 border-t border-slate-800 text-emerald-300">
                    {t.num_groups || 2} grupos × {t.teams_per_group || 4} equipos · Clasifican{' '}
                    <strong>Top {t.qualifiers_per_group || 2}</strong> por grupo a eliminación directa (
                    {t.playoff_single_leg !== false ? 'partido único' : 'ida y vuelta'})
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  onClick={() => onSelect(t.id)}
                  className="text-sm font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  {isSelected ? 'Torneo seleccionado' : 'Seleccionar torneo'}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => openEdit(t)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(t.id)}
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
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white">
                {editing.id ? 'Editar Torneo' : 'Nuevo Torneo'}
              </h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm px-3.5 py-2.5 rounded-lg">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Nombre del torneo *</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Ej: Copa Apertura Futsal 2026"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Formato</label>
                  <select
                    value={editing.format}
                    onChange={(e) =>
                      setEditing({ ...editing, format: e.target.value as TournamentFormat })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  >
                    <option value="league">Liga (Todos contra todos)</option>
                    <option value="groups_playoffs">Fase de Grupos + Playoffs</option>
                    <option value="knockout">Eliminación Directa (Llaves)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Duración por partido (min)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={editing.match_duration_minutes}
                    onChange={(e) =>
                      setEditing({ ...editing, match_duration_minutes: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Costo de inscripción por equipo ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.registration_fee}
                    onChange={(e) =>
                      setEditing({ ...editing, registration_fee: Number(e.target.value) })
                    }
                    placeholder="Ej: 100.00"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                {editing.format === 'groups_playoffs' && (
                  <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                        Configuración de Grupos y Playoffs
                      </span>
                      <span className="text-xs text-slate-400">
                        Total: {editing.num_groups * editing.teams_per_group} equipos
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Nº de grupos
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={8}
                          value={editing.num_groups}
                          onChange={(e) =>
                            setEditing({ ...editing, num_groups: Number(e.target.value) })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Equipos/grupo
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={16}
                          value={editing.teams_per_group}
                          onChange={(e) =>
                            setEditing({ ...editing, teams_per_group: Number(e.target.value) })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Clasifican/grupo
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={editing.teams_per_group}
                          value={editing.qualifiers_per_group}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              qualifiers_per_group: Number(e.target.value),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={editing.playoff_single_leg}
                        onChange={(e) =>
                          setEditing({ ...editing, playoff_single_leg: e.target.checked })
                        }
                      />
                      Eliminación directa a <strong>un solo partido</strong> (el que pierde sale)
                    </label>
                  </div>
                )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Pts Victoria</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.points_win}
                    onChange={(e) => setEditing({ ...editing, points_win: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Pts Empate</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.points_draw}
                    onChange={(e) => setEditing({ ...editing, points_draw: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Pts Derrota</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.points_loss}
                    onChange={(e) => setEditing({ ...editing, points_loss: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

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
                  {saving ? 'Guardando...' : 'Guardar Torneo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
