import { Court, CourtBlackout, Match, MatchStage, Team } from '../types';
import { detectScheduleConflicts } from './conflictService';

export const KNOCKOUT_STAGES: MatchStage[] = [
  'round_of_16',
  'quarterfinal',
  'semifinal',
  'third_place',
  'final',
];

export interface KnockoutOutcome {
  winnerId: string | null;
  loserId: string | null;
}

/** Ganador y perdedor de una llave (marcador, penales o pase directo). null si aún no está definida. */
export function getKnockoutOutcome(m: Match): KnockoutOutcome | null {
  if (m.home_team_id && !m.away_team_id) return { winnerId: m.home_team_id, loserId: null };
  if (!m.home_team_id && m.away_team_id) return { winnerId: m.away_team_id, loserId: null };
  if (!m.home_team_id || !m.away_team_id) return null;
  if (m.status !== 'finished' || m.home_score === null || m.away_score === null) return null;

  let diff = m.home_score - m.away_score;
  if (diff === 0) diff = (m.home_penalties ?? 0) - (m.away_penalties ?? 0);
  if (diff === 0) return null;
  return diff > 0
    ? { winnerId: m.home_team_id, loserId: m.away_team_id }
    : { winnerId: m.away_team_id, loserId: m.home_team_id };
}

/**
 * Busca, desde `start`, el primer turno del mismo día sin choques de cancha, equipo,
 * disponibilidad ni bloqueos. Si no existe devuelve el horario pedido, para que el
 * organizador lo ajuste a mano.
 */
export function findFreeSlot(
  start: Date,
  durationMinutes: number,
  homeTeamId: string | null,
  awayTeamId: string | null,
  activeCourts: Court[],
  occupied: Match[],
  teams: Team[],
  blackouts: CourtBlackout[],
  gapMinutes = 15
): { court_id: string | null; scheduled_at: string } {
  const courtsById = new Map(activeCourts.map((c) => [c.id, c]));
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const courtIds: (string | null)[] = activeCourts.length > 0 ? activeCourts.map((c) => c.id) : [null];
  const stepMs = (durationMinutes + gapMinutes) * 60_000;

  for (
    let slot = new Date(start);
    slot.getDate() === start.getDate();
    slot = new Date(slot.getTime() + stepMs)
  ) {
    for (const court_id of courtIds) {
      const candidate = {
        court_id,
        home_team_id: homeTeamId,
        away_team_id: awayTeamId,
        scheduled_at: slot.toISOString(),
        duration_minutes: durationMinutes,
      };
      if (detectScheduleConflicts(candidate, occupied, courtsById, teamsById, blackouts).length === 0) {
        return { court_id, scheduled_at: candidate.scheduled_at };
      }
    }
  }
  return { court_id: courtIds[0], scheduled_at: start.toISOString() };
}
