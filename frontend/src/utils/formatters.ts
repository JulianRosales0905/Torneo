import { MatchStage, MatchStatus, TournamentFormat } from '../types';

export const STAGE_LABELS: Record<MatchStage, string> = {
  league: 'Liga',
  group: 'Fase de Grupos',
  round_of_16: 'Octavos de Final',
  quarterfinal: 'Cuartos de Final',
  semifinal: 'Semifinal',
  third_place: 'Tercer Puesto',
  final: 'Final',
};

export const FORMAT_LABELS: Record<TournamentFormat, string> = {
  league: 'Liga (Todos contra todos)',
  knockout: 'Eliminación Directa (Llaves)',
  groups_playoffs: 'Grupos + Playoffs',
};

export const STATUS_LABELS: Record<MatchStatus, string> = {
  scheduled: 'Programado',
  in_progress: 'En juego',
  finished: 'Finalizado',
  postponed: 'Postergado',
};

export function formatHour12h(hour24: number, minute = 0): string {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const mm = String(minute).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}

export function formatTime12h(hhmm: string | null | undefined): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return formatHour12h(h, m);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin horario';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sin horario';
  const datePart = d.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  return `${datePart} · ${formatHour12h(d.getHours(), d.getMinutes())}`;
}

export function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(val: string): string | null {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}
