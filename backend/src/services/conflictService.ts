import { Court, CourtBlackout, Match, ScheduleConflict, Team } from '../types';

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Checks whether a court (or all courts when blackout.court_id === null)
 * is blocked during [startDate, startDate + durationMinutes].
 */
export function findMatchingBlackout(
  courtId: string | null,
  startDate: Date,
  durationMinutes: number,
  blackouts: CourtBlackout[]
): CourtBlackout | null {
  if (!blackouts || blackouts.length === 0) return null;

  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${startDate.getFullYear()}-${pad(startDate.getMonth() + 1)}-${pad(
    startDate.getDate()
  )}`;
  const dayOfWeek = startDate.getDay(); // 0=Sun..6=Sat
  const matchStartMin = startDate.getHours() * 60 + startDate.getMinutes();
  const matchEndMin = matchStartMin + Math.max(15, durationMinutes || 60);

  for (const b of blackouts) {
    // Applies if blackout is for ALL courts (null) or matches this specific court
    if (b.court_id !== null && b.court_id !== courtId) continue;

    // Date / day-of-week filter
    if (b.specific_date) {
      if (b.specific_date !== dateStr) continue;
    } else if (b.day_of_week !== null && b.day_of_week !== undefined) {
      if (b.day_of_week !== dayOfWeek) continue;
    }

    const bStart = timeToMinutes(b.start_time);
    const bEnd = timeToMinutes(b.end_time);

    // Overlap: matchStartMin < bEnd && bStart < matchEndMin
    if (matchStartMin < bEnd && bStart < matchEndMin) {
      return b;
    }
  }

  return null;
}

export interface ConflictCandidate {
  id?: string;
  court_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  status?: string;
}

export function detectScheduleConflicts(
  candidate: ConflictCandidate,
  existingMatches: Match[],
  courtsById: Map<string, Court>,
  teamsById: Map<string, Team>,
  blackouts: CourtBlackout[] = []
): ScheduleConflict[] {
  if (!candidate.scheduled_at || candidate.status === 'postponed') {
    return [];
  }

  const startA = new Date(candidate.scheduled_at).getTime();
  if (Number.isNaN(startA)) return [];
  const endA = startA + Math.max(15, candidate.duration_minutes || 60) * 60_000;

  const conflicts: ScheduleConflict[] = [];

  // Check court blackouts (unavailable hours)
  const matchedBlackout = findMatchingBlackout(
    candidate.court_id,
    new Date(startA),
    candidate.duration_minutes,
    blackouts
  );
  if (matchedBlackout) {
    const courtLabel =
      matchedBlackout.court_id === null
        ? 'Ninguna cancha está disponible'
        : `${courtsById.get(matchedBlackout.court_id)?.name || 'La cancha seleccionada'} no está disponible`;
    const reasonText = matchedBlackout.reason ? ` (${matchedBlackout.reason})` : '';
    conflicts.push({
      type: 'court',
      conflicting_match_id: '',
      message: `Horario bloqueado: ${courtLabel} de ${matchedBlackout.start_time} a ${matchedBlackout.end_time}${reasonText}.`,
    });
  }

  // Check team time-of-day availability (including per-day schedule_rules)
  const scheduledDate = new Date(startA);
  const scheduledMin = scheduledDate.getHours() * 60 + scheduledDate.getMinutes();
  const scheduledDay = scheduledDate.getDay();
  const pad = (n: number) => String(n).padStart(2, '0');
  const scheduledDateStr = `${scheduledDate.getFullYear()}-${pad(scheduledDate.getMonth() + 1)}-${pad(
    scheduledDate.getDate()
  )}`;
  const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const defaultNightCutoff = 18 * 60;
  const candidateTeamsForPref = [candidate.home_team_id, candidate.away_team_id].filter(
    Boolean
  ) as string[];

  for (const teamId of candidateTeamsForPref) {
    const team = teamsById.get(teamId);
    if (!team) continue;

    const rules = Array.isArray(team.schedule_rules) ? team.schedule_rules : [];
    if (rules.length > 0) {
      for (const rule of rules) {
        if (rule.specific_date && rule.specific_date !== scheduledDateStr) continue;
        if (!rule.specific_date && rule.day_of_week !== null && rule.day_of_week !== scheduledDay) {
          continue;
        }
        const dayLabel = rule.specific_date
          ? `el ${rule.specific_date}`
          : rule.day_of_week !== null
          ? `los ${dayNames[rule.day_of_week]}`
          : 'todos los días';
        const mode = rule.preference;
        const startMin = rule.time_limit ? timeToMinutes(rule.time_limit) : null;
        const endMin = rule.end_time ? timeToMinutes(rule.end_time) : null;

        if ((mode === 'night' || mode === 'from') && startMin !== null && scheduledMin < startMin) {
          conflicts.push({
            type: 'availability',
            conflicting_match_id: '',
            message: `Restricción de horario: ${team.name} ${dayLabel} solo puede jugar desde las ${rule.time_limit} en adelante.`,
          });
        } else if (
          (mode === 'afternoon' || mode === 'until') &&
          startMin !== null &&
          scheduledMin > startMin
        ) {
          conflicts.push({
            type: 'availability',
            conflicting_match_id: '',
            message: `Restricción de horario: ${team.name} ${dayLabel} solo puede jugar a las ${rule.time_limit} o antes.`,
          });
        } else if (mode === 'between' && startMin !== null && endMin !== null) {
          if (scheduledMin < startMin || scheduledMin > endMin) {
            conflicts.push({
              type: 'availability',
              conflicting_match_id: '',
              message: `Restricción de horario: ${team.name} ${dayLabel} solo puede jugar entre las ${rule.time_limit} y las ${rule.end_time}.`,
            });
          }
        } else if (mode === 'exact' && startMin !== null && scheduledMin !== startMin) {
          conflicts.push({
            type: 'availability',
            conflicting_match_id: '',
            message: `Restricción de horario: ${team.name} ${dayLabel} solo puede jugar a las ${rule.time_limit}.`,
          });
        } else if (mode === 'unavailable') {
          if (startMin === null || endMin === null) {
            conflicts.push({
              type: 'availability',
              conflicting_match_id: '',
              message: `Restricción de horario: ${team.name} no puede jugar ${dayLabel}.`,
            });
          } else {
            const matchEndMin = scheduledMin + Math.max(15, candidate.duration_minutes || 60);
            if (scheduledMin < endMin && startMin < matchEndMin) {
              conflicts.push({
                type: 'availability',
                conflicting_match_id: '',
                message: `Restricción de horario: ${team.name} no puede jugar ${dayLabel} entre las ${rule.time_limit} y las ${rule.end_time}.`,
              });
            }
          }
        }
      }
      continue;
    }

    // Legacy fallback when schedule_rules is empty
    if (team.time_preference === 'night') {
      const minAllowed = team.time_limit ? timeToMinutes(team.time_limit) : defaultNightCutoff;
      const label = team.time_limit || '18:00';
      if (scheduledMin < minAllowed) {
        conflicts.push({
          type: 'availability',
          conflicting_match_id: '',
          message: `Restricción de horario: ${team.name} solo puede jugar en la noche desde las ${label} en adelante.`,
        });
      }
    } else if (team.time_preference === 'afternoon') {
      if (team.time_limit) {
        const maxAllowed = timeToMinutes(team.time_limit);
        if (scheduledMin > maxAllowed) {
          conflicts.push({
            type: 'availability',
            conflicting_match_id: '',
            message: `Restricción de horario: ${team.name} solo puede jugar en la tarde a las ${team.time_limit} o antes.`,
          });
        }
      } else if (scheduledMin >= defaultNightCutoff) {
        conflicts.push({
          type: 'availability',
          conflicting_match_id: '',
          message: `Restricción de horario: ${team.name} solo puede jugar en horario de tarde (antes de las 18:00).`,
        });
      }
    }
  }

  for (const m of existingMatches) {
    if (candidate.id && m.id === candidate.id) continue;
    if (!m.scheduled_at || m.status === 'postponed') continue;

    const startB = new Date(m.scheduled_at).getTime();
    if (Number.isNaN(startB)) continue;
    const endB = startB + Math.max(15, m.duration_minutes || 60) * 60_000;

    // Interval overlap: startA < endB && startB < endA
    const overlaps = startA < endB && startB < endA;
    if (!overlaps) continue;

    if (candidate.court_id && m.court_id && candidate.court_id === m.court_id) {
      const courtName = courtsById.get(candidate.court_id)?.name || 'la cancha seleccionada';
      const timeStr = new Date(m.scheduled_at).toLocaleString('es-ES', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      conflicts.push({
        type: 'court',
        conflicting_match_id: m.id,
        message: `Choque de cancha: ${courtName} ya tiene un partido programado el ${timeStr}.`,
      });
    }

    const candidateTeams = [candidate.home_team_id, candidate.away_team_id].filter(Boolean) as string[];
    const matchTeams = [m.home_team_id, m.away_team_id].filter(Boolean) as string[];

    for (const teamId of candidateTeams) {
      if (matchTeams.includes(teamId)) {
        const teamName = teamsById.get(teamId)?.name || 'Un equipo';
        const timeStr = new Date(m.scheduled_at).toLocaleString('es-ES', {
          dateStyle: 'short',
          timeStyle: 'short',
        });
        conflicts.push({
          type: 'team',
          conflicting_match_id: m.id,
          message: `Choque de equipo: ${teamName} ya juega otro partido el ${timeStr}.`,
        });
      }
    }
  }

  return conflicts;
}
