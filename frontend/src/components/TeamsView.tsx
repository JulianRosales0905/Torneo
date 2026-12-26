import React, { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  Clock,
  Copy,
  Edit3,
  FileText,
  Lock,
  Moon,
  Plus,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  Court,
  Match,
  Player,
  ScheduleRuleMode,
  Team,
  TeamScheduleRule,
  Tournament,
} from '../types';
import { formatTime12h } from '../utils/formatters';
import { PlanillasModal } from './PlanillasModal';
import { RosterModal } from './RosterModal';
import { toast } from './Toaster';

interface TeamsViewProps {
  tournament: Tournament;
  teams: Team[];
  matches: Match[];
  courts: Court[];
  players: Player[];
  playersEnabled: boolean;
  onRefresh: () => Promise<void>;
}

const COLORS = [
  '#10b981', '#059669', '#84cc16', '#14b8a6', '#06b6d4',
  '#3b82f6', '#1d4ed8', '#6366f1', '#8b5cf6', '#a855f7',
  '#ec4899', '#f43f5e', '#ef4444', '#991b1b', '#f97316',
  '#f59e0b', '#eab308', '#92400e', '#475569', '#0f172a',
];

const DAY_OPTIONS: { value: string; label: string; short: string }[] = [
  { value: '6', label: 'Sábados', short: 'Sáb' },
  { value: '0', label: 'Domingos', short: 'Dom' },
  { value: 'ALL', label: 'Todos los días', short: 'Todos' },
  { value: '1', label: 'Lunes', short: 'Lun' },
  { value: '2', label: 'Martes', short: 'Mar' },
  { value: '3', label: 'Miércoles', short: 'Mié' },
  { value: '4', label: 'Jueves', short: 'Jue' },
  { value: '5', label: 'Viernes', short: 'Vie' },
];

const QUICK_DATES = [
  { value: '2026-12-26', label: 'Sáb 26 Dic' },
  { value: '2026-12-27', label: 'Dom 27 Dic' },
  { value: '2027-01-02', label: 'Sáb 2 Ene' },
  { value: '2027-01-03', label: 'Dom 3 Ene' },
];

function normalizeMode(pref: ScheduleRuleMode): 'from' | 'until' | 'between' | 'exact' | 'unavailable' {
  if (pref === 'night') return 'from';
  if (pref === 'afternoon') return 'until';
  return pref;
}

function shortDateLabel(yyyyMmDd: string): string {
  const quick = QUICK_DATES.find((q) => q.value === yyyyMmDd);
  if (quick) return quick.label;
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return yyyyMmDd;
  return dt.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
}

function shortWhenLabel(rule: TeamScheduleRule): string {
  if (rule.specific_date) return shortDateLabel(rule.specific_date);
  if (rule.day_of_week === null || rule.day_of_week === undefined) return 'Todos';
  return DAY_OPTIONS.find((d) => d.value === String(rule.day_of_week))?.short || '';
}

function describeRule(rule: TeamScheduleRule): string {
  const when = rule.specific_date
    ? `El ${shortDateLabel(rule.specific_date)}`
    : rule.day_of_week === null || rule.day_of_week === undefined
    ? 'Todos los días'
    : `Los ${DAY_OPTIONS.find((d) => d.value === String(rule.day_of_week))?.label || ''}`;

  const mode = normalizeMode(rule.preference);
  const startTxt = formatTime12h(rule.time_limit || '18:00');
  const endTxt = formatTime12h(rule.end_time || '20:00');

  if (mode === 'from') return `${when}: solo desde las ${startTxt} en adelante`;
  if (mode === 'until')
    return `${when}: solo hasta las ${formatTime12h(rule.time_limit || '16:00')}`;
  if (mode === 'between')
    return `${when}: solo entre las ${formatTime12h(rule.time_limit || '16:00')} y las ${endTxt}`;
  if (mode === 'exact')
    return `${when}: solo a las ${formatTime12h(rule.time_limit || '19:00')}`;
  if (mode === 'unavailable') {
    if (!rule.time_limit || !rule.end_time) return `${when}: no puede jugar (todo el día)`;
    return `${when}: no puede jugar de ${formatTime12h(rule.time_limit)} a ${formatTime12h(rule.end_time)}`;
  }
  return when;
}

function compactRuleBadge(rule: TeamScheduleRule) {
  const when = shortWhenLabel(rule);
  const mode = normalizeMode(rule.preference);
  const startTxt = formatTime12h(rule.time_limit);
  const endTxt = formatTime12h(rule.end_time);

  if (mode === 'from') {
    return {
      cls: 'bg-indigo-500/20 text-indigo-300',
      icon: <Moon className="w-3 h-3" />,
      text: `${when} ≥ ${startTxt}`,
    };
  }
  if (mode === 'until') {
    return {
      cls: 'bg-amber-500/20 text-amber-300',
      icon: <Sun className="w-3 h-3" />,
      text: `${when} ≤ ${startTxt}`,
    };
  }
  if (mode === 'between') {
    return {
      cls: 'bg-sky-500/20 text-sky-300',
      icon: <Clock className="w-3 h-3" />,
      text: `${when} ${startTxt}–${endTxt}`,
    };
  }
  if (mode === 'exact') {
    return {
      cls: 'bg-emerald-500/20 text-emerald-300',
      icon: <Clock className="w-3 h-3" />,
      text: `${when} = ${startTxt}`,
    };
  }
  return {
    cls: 'bg-rose-500/20 text-rose-300',
    icon: <Ban className="w-3 h-3" />,
    text:
      rule.time_limit && rule.end_time
        ? `${when} No ${startTxt}–${endTxt}`
        : `${when} No juega`,
  };
}

function extractTeamRules(t: Team): TeamScheduleRule[] {
  if (Array.isArray(t.schedule_rules) && t.schedule_rules.length > 0) {
    return t.schedule_rules;
  }
  if (t.time_preference && t.time_preference !== 'any') {
    return [
      {
        day_of_week: null,
        specific_date: null,
        preference: t.time_preference === 'afternoon' ? 'until' : 'from',
        time_limit: t.time_limit || (t.time_preference === 'afternoon' ? '16:00' : '18:00'),
        end_time: null,
      },
    ];
  }
  return [];
}

export const TeamsView: React.FC<TeamsViewProps> = ({
  tournament,
  teams,
  matches,
  courts,
  players,
  playersEnabled,
  onRefresh,
}) => {
  // Team basic info modal
  const [editing, setEditing] = useState<{
    id?: string;
    name: string;
    short_name: string;
    color: string;
    registration_fee: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  // Dedicated Schedule Rules modal
  const [scheduleTeam, setScheduleTeam] = useState<Team | null>(null);
  const [rulesDraft, setRulesDraft] = useState<TeamScheduleRule[]>([]);
  const [savingRules, setSavingRules] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const handleCopyTeamsJson = async () => {
    const payload = teams.map((t) => {
      const rules = extractTeamRules(t);
      return {
        equipo: t.name,
        abreviatura: t.short_name,
        grupo: t.group_name || 'Sin grupo',
        restricciones_texto:
          rules.length > 0 ? rules.map(describeRule) : ['Sin restricciones (cualquier horario)'],
        reglas: rules,
      };
    });
    const text = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2500);
  };

  const usedColorsMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teams) {
      if (editing?.id && t.id === editing.id) continue;
      if (t.color) map.set(t.color.toLowerCase(), t.name);
    }
    return map;
  }, [teams, editing?.id]);

  const currentColorTakenBy = editing
    ? usedColorsMap.get(editing.color.toLowerCase()) || null
    : null;

  const [planillas, setPlanillas] = useState<{ teamId?: string } | null>(null);
  const [rosterTeam, setRosterTeam] = useState<Team | null>(null);

  const openRoster = (t: Team) => {
    if (playersEnabled) {
      setRosterTeam(t);
    } else {
      toast(
        'Para guardar jugadores, ejecuta supabase/migration_events_penalties.sql en Supabase. Las planillas en blanco ya se pueden imprimir.',
        'error'
      );
    }
  };

  const openNew = () => {
    const taken = new Set(teams.map((t) => t.color.toLowerCase()));
    const firstAvailable = COLORS.find((c) => !taken.has(c.toLowerCase())) || COLORS[0];
    setEditing({
      name: '',
      short_name: '',
      color: firstAvailable,
      registration_fee: '',
    });
  };

  const openEdit = (t: Team) => {
    setEditing({
      id: t.id,
      name: t.name,
      short_name: t.short_name,
      color: t.color,
      registration_fee:
        t.registration_fee !== null && t.registration_fee !== undefined
          ? String(t.registration_fee)
          : '',
    });
  };

  const openScheduleModal = (t: Team) => {
    setScheduleTeam(t);
    setRulesDraft(extractTeamRules(t).map((r) => ({ ...r, preference: normalizeMode(r.preference) })));
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim() || currentColorTakenBy) return;
    setSaving(true);
    try {
      const payload = {
        tournament_id: tournament.id,
        name: editing.name.trim(),
        short_name: editing.short_name.trim() || editing.name.trim().slice(0, 3).toUpperCase(),
        color: editing.color,
        registration_fee:
          editing.registration_fee.trim() === '' ? null : Number(editing.registration_fee),
      };
      if (editing.id) {
        await api.updateTeam(editing.id, payload);
      } else {
        await api.createTeam(payload);
      }
      setEditing(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!scheduleTeam) return;
    setSavingRules(true);
    try {
      await api.updateTeam(scheduleTeam.id, {
        time_preference: 'any',
        time_limit: null,
        schedule_rules: rulesDraft,
      });
      setScheduleTeam(null);
      await onRefresh();
    } finally {
      setSavingRules(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este equipo del torneo?')) return;
    await api.deleteTeam(id);
    await onRefresh();
  };

  const addNewRule = () => {
    setRulesDraft((prev) => [
      ...prev,
      {
        day_of_week: 6,
        specific_date: null,
        preference: 'from',
        time_limit: '18:00',
        end_time: null,
      },
    ]);
  };

  const updateRule = (idx: number, patch: Partial<TeamScheduleRule>) => {
    setRulesDraft((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRule = (idx: number) => {
    setRulesDraft((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display tracking-wider text-white">
            Equipos — {tournament.name}
          </h2>
          <p className="text-sm text-slate-400">
            Registra los jugadores de cada equipo, imprime sus planillas y configura sus restricciones de horario.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {teams.length > 0 && (
            <button
              onClick={handleCopyTeamsJson}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                copiedJson
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
            >
              {copiedJson ? (
                <>
                  <Check className="w-4 h-4" />
                  ¡JSON copiado!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-emerald-400" />
                  Copiar JSON
                </>
              )}
            </button>
          )}
          {teams.length > 0 && (
            <button
              onClick={() => setPlanillas({})}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              Planillas
            </button>
          )}
          <button
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-950/30 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Agregar Equipo
          </button>
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-slate-300 font-medium">No hay equipos inscritos todavía.</p>
          <p className="text-sm text-slate-500">Agrega al menos 2 equipos para poder generar cruces.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {teams.map((t) => {
            const rules = extractTeamRules(t);
            return (
              <div
                key={t.id}
                className="pro-card bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shrink-0 shadow-md"
                      style={{ backgroundColor: t.color }}
                    >
                      {t.short_name || t.name.slice(0, 3).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{t.name}</p>
                      {tournament.format === 'groups_playoffs' && (
                        <p className="text-xs text-slate-400">
                          {t.group_name ? t.group_name : 'Sin grupo asignado'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEdit(t)}
                      title="Editar datos del equipo"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(t.id)}
                      title="Eliminar equipo"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Schedule rules summary + quick button */}
                <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {rules.length === 0 ? (
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Cualquier horario
                      </span>
                    ) : (
                      rules.map((r, idx) => {
                        const b = compactRuleBadge(r);
                        return (
                          <span
                            key={idx}
                            title={describeRule(r)}
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md ${b.cls}`}
                          >
                            {b.icon}
                            {b.text}
                          </span>
                        );
                      })
                    )}
                  </div>

                  <button
                    onClick={() => openScheduleModal(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium shrink-0 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    Horarios
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openRoster(t)}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    Jugadores ({players.filter((p) => p.team_id === t.id).length})
                  </button>
                  <button
                    onClick={() => setPlanillas({ teamId: t.id })}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-400" />
                    Planilla
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {planillas && (
        <PlanillasModal
          tournament={tournament}
          teams={teams}
          matches={matches}
          courts={courts}
          players={players}
          initialTeamId={planillas.teamId}
          onClose={() => setPlanillas(null)}
        />
      )}

      {rosterTeam && (
        <RosterModal
          key={rosterTeam.id}
          team={rosterTeam}
          players={players}
          onClose={() => setRosterTeam(null)}
          onSaved={onRefresh}
        />
      )}

      {/* Create / Edit Team Basic Info Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white">
                {editing.id ? 'Editar Equipo' : 'Nuevo Equipo'}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTeam} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Nombre *</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Ej: Atlético Central"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Abreviatura</label>
                <input
                  maxLength={5}
                  value={editing.short_name}
                  onChange={(e) =>
                    setEditing({ ...editing, short_name: e.target.value.toUpperCase() })
                  }
                  placeholder="ATC"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Cuota personalizada ($) — opcional (si queda vacío usa $
                  {Number(tournament.registration_fee || 0).toFixed(2)})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.registration_fee}
                  onChange={(e) => setEditing({ ...editing, registration_fee: e.target.value })}
                  placeholder={`Por defecto: ${Number(tournament.registration_fee || 0).toFixed(2)}`}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium text-slate-400">
                    Color distintivo
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <span>Otro color:</span>
                    <input
                      type="color"
                      value={editing.color}
                      onChange={(e) => setEditing({ ...editing, color: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border border-slate-700 bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] uppercase text-slate-400">
                      {editing.color}
                    </span>
                  </label>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2.5 sm:gap-2">
                  {COLORS.map((c) => {
                    const takenBy = usedColorsMap.get(c.toLowerCase());
                    const isUsed = Boolean(takenBy);
                    const isSelected = editing.color.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        type="button"
                        key={c}
                        disabled={isUsed}
                        onClick={() => !isUsed && setEditing({ ...editing, color: c })}
                        title={isUsed ? `Bloqueado — usado por ${takenBy}` : c}
                        className={`relative w-9 h-9 sm:w-7 sm:h-7 mx-auto rounded-full flex items-center justify-center transition-transform border border-white/15 ${
                          isUsed
                            ? 'opacity-25 cursor-not-allowed'
                            : isSelected
                            ? 'ring-2 ring-emerald-400 scale-110 cursor-pointer'
                            : 'opacity-85 hover:opacity-100 cursor-pointer'
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {isUsed && <Lock className="w-3 h-3 text-white drop-shadow-xs" />}
                      </button>
                    );
                  })}
                </div>
                {currentColorTakenBy && (
                  <p className="text-xs text-rose-400 mt-2">
                    Este color ya está en uso por <strong>{currentColorTakenBy}</strong>. Elige otro
                    color disponible.
                  </p>
                )}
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
                  disabled={saving || Boolean(currentColorTakenBy)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Team Schedule / Availability Modal */}
      {scheduleTeam && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs text-white"
                  style={{ backgroundColor: scheduleTeam.color }}
                >
                  {scheduleTeam.short_name || scheduleTeam.name.slice(0, 3).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-white">
                    Horarios de {scheduleTeam.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configura restricciones o excepciones por día o fecha puntual.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setScheduleTeam(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {rulesDraft.length === 0 ? (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-6 text-center space-y-3">
                  <Clock className="w-7 h-7 text-emerald-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-200">
                    Sin restricciones de horario
                  </p>
                  <p className="text-xs text-slate-400">
                    Este equipo puede jugar normalmente en cualquier día y horario (tarde o noche).
                  </p>
                  <button
                    type="button"
                    onClick={addNewRule}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Agregar restricción de horario
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {rulesDraft.map((rule, idx) => {
                    const mode = normalizeMode(rule.preference);
                    const usesSpecificDate = Boolean(rule.specific_date);
                    const isAllDayUnavailable =
                      mode === 'unavailable' && (!rule.time_limit || !rule.end_time);

                    return (
                      <div
                        key={idx}
                        className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3"
                      >
                        {/* Row 1: When (Day of week vs Specific date) + Remove */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                updateRule(idx, { specific_date: null, day_of_week: 6 })
                              }
                              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                                !usesSpecificDate
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Día de semana
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateRule(idx, {
                                  specific_date: '2026-12-26',
                                  day_of_week: null,
                                })
                              }
                              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                                usesSpecificDate
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Fecha exacta
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeRule(idx)}
                            className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Quitar
                          </button>
                        </div>

                        {/* Day selector or Quick Dates + Date input */}
                        {!usesSpecificDate ? (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-400 mb-1">
                              ¿Qué día aplica?
                            </label>
                            <select
                              value={rule.day_of_week === null ? 'ALL' : String(rule.day_of_week)}
                              onChange={(e) =>
                                updateRule(idx, {
                                  day_of_week:
                                    e.target.value === 'ALL' ? null : Number(e.target.value),
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                            >
                              {DAY_OPTIONS.map((d) => (
                                <option key={d.value} value={d.value}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {QUICK_DATES.map((qd) => (
                                <button
                                  type="button"
                                  key={qd.value}
                                  onClick={() => updateRule(idx, { specific_date: qd.value })}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                                    rule.specific_date === qd.value
                                      ? 'bg-emerald-600 border-emerald-500 text-white'
                                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                  }`}
                                >
                                  <Calendar className="w-3 h-3" />
                                  {qd.label}
                                </button>
                              ))}
                            </div>
                            <input
                              type="date"
                              value={rule.specific_date || ''}
                              onChange={(e) =>
                                updateRule(idx, { specific_date: e.target.value || '2026-12-26' })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
                            />
                          </div>
                        )}

                        {/* Rule Type & Time Inputs */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-400 mb-1">
                              Tipo de restricción
                            </label>
                            <select
                              value={mode}
                              onChange={(e) => {
                                const nextMode = e.target.value as
                                  | 'from'
                                  | 'until'
                                  | 'between'
                                  | 'exact'
                                  | 'unavailable';
                                if (nextMode === 'between') {
                                  updateRule(idx, {
                                    preference: 'between',
                                    time_limit: rule.time_limit || '17:00',
                                    end_time: rule.end_time || '20:00',
                                  });
                                } else if (nextMode === 'unavailable') {
                                  updateRule(idx, {
                                    preference: 'unavailable',
                                    time_limit: '',
                                    end_time: null,
                                  });
                                } else if (nextMode === 'until') {
                                  updateRule(idx, {
                                    preference: 'until',
                                    time_limit: rule.time_limit || '16:00',
                                    end_time: null,
                                  });
                                } else if (nextMode === 'exact') {
                                  updateRule(idx, {
                                    preference: 'exact',
                                    time_limit: rule.time_limit || '19:00',
                                    end_time: null,
                                  });
                                } else {
                                  updateRule(idx, {
                                    preference: 'from',
                                    time_limit: rule.time_limit || '18:00',
                                    end_time: null,
                                  });
                                }
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                            >
                              <option value="from">Solo desde una hora (≥)</option>
                              <option value="until">Solo hasta una hora (≤)</option>
                              <option value="between">Solo entre un rango de horas</option>
                              <option value="exact">Solo a una hora exacta</option>
                              <option value="unavailable">No puede jugar</option>
                            </select>
                          </div>

                          {/* Time Controls */}
                          {mode === 'between' ? (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                  Desde
                                </label>
                                <input
                                  type="time"
                                  value={rule.time_limit}
                                  onChange={(e) => updateRule(idx, { time_limit: e.target.value })}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                  Hasta
                                </label>
                                <input
                                  type="time"
                                  value={rule.end_time || '20:00'}
                                  onChange={(e) => updateRule(idx, { end_time: e.target.value })}
                                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-sm text-white"
                                />
                              </div>
                            </div>
                          ) : mode === 'unavailable' ? (
                            <div className="space-y-2">
                              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                                <input
                                  type="checkbox"
                                  checked={isAllDayUnavailable}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      updateRule(idx, { time_limit: '', end_time: null });
                                    } else {
                                      updateRule(idx, { time_limit: '14:00', end_time: '18:00' });
                                    }
                                  }}
                                />
                                Todo el día
                              </label>
                              {!isAllDayUnavailable && (
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="time"
                                    value={rule.time_limit}
                                    onChange={(e) =>
                                      updateRule(idx, { time_limit: e.target.value })
                                    }
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                                  />
                                  <input
                                    type="time"
                                    value={rule.end_time || '18:00'}
                                    onChange={(e) => updateRule(idx, { end_time: e.target.value })}
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                                {mode === 'from'
                                  ? 'A partir de las:'
                                  : mode === 'until'
                                  ? 'Como máximo a las:'
                                  : 'Hora exacta:'}
                              </label>
                              <input
                                type="time"
                                value={rule.time_limit}
                                onChange={(e) => updateRule(idx, { time_limit: e.target.value })}
                                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
                              />
                            </div>
                          )}
                        </div>

                        {/* Live Human-readable Preview */}
                        <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                          {describeRule(rule)}
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={addNewRule}
                    className="w-full py-2.5 rounded-xl border border-dashed border-slate-700 hover:border-emerald-500/60 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/5 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Agregar otra excepción de horario
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setScheduleTeam(null)}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingRules}
                  onClick={handleSaveSchedule}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingRules ? 'Guardando...' : 'Guardar Horarios'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
