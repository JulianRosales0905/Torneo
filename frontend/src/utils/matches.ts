import { Match, MatchEventType, MatchStage } from '../types';

const KNOCKOUT: MatchStage[] = ['round_of_16', 'quarterfinal', 'semifinal', 'third_place', 'final'];

export const EVENT_LABELS: Record<MatchEventType, string> = {
  goal: 'Gol',
  own_goal: 'Autogol',
  yellow_card: 'Amarilla',
  red_card: 'Roja',
};

export function isKnockout(m: Pick<Match, 'stage'>): boolean {
  return KNOCKOUT.includes(m.stage);
}

/** Lado ganador de un partido finalizado, contando penales en llaves. null = empate o sin definir. */
export function getWinnerSide(m: Match): 'home' | 'away' | null {
  if (m.status !== 'finished' || m.home_score === null || m.away_score === null) return null;
  let diff = m.home_score - m.away_score;
  if (diff === 0 && isKnockout(m)) diff = (m.home_penalties ?? 0) - (m.away_penalties ?? 0);
  return diff > 0 ? 'home' : diff < 0 ? 'away' : null;
}

export function formatPenalties(m: Match): string | null {
  return m.home_penalties != null && m.away_penalties != null
    ? `Penales ${m.home_penalties}-${m.away_penalties}`
    : null;
}

/** Orden cronológico; los partidos sin horario van al final. */
export function byDate(a: Match, b: Match): number {
  if (a.scheduled_at && b.scheduled_at) return a.scheduled_at.localeCompare(b.scheduled_at);
  if (a.scheduled_at) return -1;
  if (b.scheduled_at) return 1;
  return a.round_number - b.round_number;
}

export function toDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Próximos `count` sábados y domingos, contando desde `from` inclusive (YYYY-MM-DD). */
export function nextWeekendDays(from: Date, count: number): string[] {
  const days: string[] = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (days.length < count) {
    if (cursor.getDay() === 0 || cursor.getDay() === 6) days.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/**
 * Día y hora sugeridos para la ronda que sigue a `round`: el mismo día, al terminar el último
 * partido, si aún no ha pasado; si no, el siguiente día de fin de semana.
 */
export function suggestAfterRound(round: Match[]): { date: string; hour: number } {
  const ends = round
    .filter((m) => m.scheduled_at)
    .map((m) => new Date(m.scheduled_at!).getTime() + (m.duration_minutes + 15) * 60_000);
  if (ends.length > 0) {
    const last = new Date(Math.max(...ends));
    const hour = last.getHours() + (last.getMinutes() > 0 ? 1 : 0);
    if (toDateKey(last) >= toDateKey(new Date()) && hour >= 6 && hour <= 22) {
      return { date: toDateKey(last), hour };
    }
  }
  return { date: suggestNextRoundDate(round), hour: 15 };
}

/** Fecha sugerida para la siguiente ronda: el primer día de fin de semana tras el último partido. */
export function suggestNextRoundDate(matches: Match[]): string {
  const from = new Date();
  for (const m of matches) {
    if (!m.scheduled_at) continue;
    const dayAfter = new Date(m.scheduled_at);
    dayAfter.setDate(dayAfter.getDate() + 1);
    if (dayAfter > from) from.setTime(dayAfter.getTime());
  }
  return nextWeekendDays(from, 1)[0];
}
