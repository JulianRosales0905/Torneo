import {
  Court,
  CourtBlackout,
  HealthResponse,
  Match,
  MatchEvent,
  PaymentsSummaryResponse,
  Player,
  ScheduleConflict,
  StandingsResponse,
  Team,
  TeamPayment,
  Tournament,
  TournamentExpense,
} from '../types';

const API_BASE =
  import.meta.env.VITE_API_URL || 'https://torneo-npcr.onrender.com/api';

export class ApiError extends Error {
  status: number;
  conflicts?: ScheduleConflict[];

  constructor(message: string, status: number, conflicts?: ScheduleConflict[]) {
    super(message);
    this.status = status;
    this.conflicts = conflicts;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || `Error HTTP ${res.status}`,
      res.status,
      data.conflicts
    );
  }
  return data as T;
}

export const api = {
  health: () => request<HealthResponse>('/health'),

  // Tournaments
  listTournaments: () => request<Tournament[]>('/tournaments'),
  createTournament: (body: Partial<Tournament>) =>
    request<Tournament>('/tournaments', { method: 'POST', body: JSON.stringify(body) }),
  updateTournament: (id: string, body: Partial<Tournament>) =>
    request<Tournament>(`/tournaments/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteTournament: (id: string) =>
    request<void>(`/tournaments/${id}`, { method: 'DELETE' }),
  getStandings: (tournamentId: string) =>
    request<StandingsResponse>(`/tournaments/${tournamentId}/standings`),
  generateFixture: (
    tournamentId: string,
    body: {
      mode: 'league' | 'groups' | 'knockout' | 'playoffs_from_groups';
      doubleRoundRobin?: boolean;
      startDate?: string;
      playDates?: string[];
      dayStartHour?: number;
      dayEndHour?: number;
      slotGapMinutes?: number;
      matchesPerDayPerCourt?: number;
      nightStartHour?: number;
      qualifiersPerGroup?: number;
      clearExisting?: boolean;
      useAi?: boolean;
      aiInstructions?: string;
      customPairings?: Array<{
        home_team_id: string | null;
        away_team_id: string | null;
        stage: 'round_of_16' | 'quarterfinal' | 'semifinal' | 'final';
        bracket_slot: number;
      }>;
    }
  ) =>
    request<{
      count: number;
      conflictCount?: number;
      matches: Match[];
      usedAi?: boolean;
      aiSummary?: string;
      aiWarning?: string;
    }>(
      `/tournaments/${tournamentId}/generate-fixture`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  advanceKnockout: (
    tournamentId: string,
    body: { scheduledAt?: string | null; thirdPlace?: boolean } = {}
  ) =>
    request<{ stage: string; matches: Match[] }>(
      `/tournaments/${tournamentId}/advance-knockout`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  rollbackKnockout: (tournamentId: string, all = false) =>
    request<{ removed: number; stage: string }>(
      `/tournaments/${tournamentId}/rollback-knockout`,
      { method: 'POST', body: JSON.stringify({ all }) }
    ),
  resetScores: (tournamentId: string, clearKnockout = true) =>
    request<{ resetCount: number }>(`/tournaments/${tournamentId}/reset-scores`, {
      method: 'POST',
      body: JSON.stringify({ clearKnockout }),
    }),
  autoAssignGroups: (tournamentId: string, shuffle = false) =>
    request<{ count: number; teams: Team[] }>(
      `/tournaments/${tournamentId}/auto-assign-groups`,
      { method: 'POST', body: JSON.stringify({ shuffle }) }
    ),

  // Courts
  listCourts: () => request<Court[]>('/courts'),
  createCourt: (body: Partial<Court>) =>
    request<Court>('/courts', { method: 'POST', body: JSON.stringify(body) }),
  updateCourt: (id: string, body: Partial<Court>) =>
    request<Court>(`/courts/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteCourt: (id: string) =>
    request<void>(`/courts/${id}`, { method: 'DELETE' }),
  listCourtBlackouts: () => request<CourtBlackout[]>('/courts/blackouts'),
  createCourtBlackout: (body: {
    court_id: string | null;
    day_of_week: number | null;
    specific_date: string | null;
    start_time: string;
    end_time: string;
    reason?: string;
  }) =>
    request<CourtBlackout>('/courts/blackouts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteCourtBlackout: (id: string) =>
    request<void>(`/courts/blackouts/${id}`, { method: 'DELETE' }),

  // Teams
  listTeams: (tournamentId?: string) =>
    request<Team[]>(tournamentId ? `/teams?tournamentId=${tournamentId}` : '/teams'),
  createTeam: (body: Partial<Team>) =>
    request<Team>('/teams', { method: 'POST', body: JSON.stringify(body) }),
  updateTeam: (id: string, body: Partial<Team>) =>
    request<Team>(`/teams/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteTeam: (id: string) =>
    request<void>(`/teams/${id}`, { method: 'DELETE' }),

  // Matches
  listMatches: (tournamentId?: string) =>
    request<Match[]>(tournamentId ? `/matches?tournamentId=${tournamentId}` : '/matches'),
  createMatch: (body: Partial<Match> & { allow_conflicts?: boolean }) =>
    request<Match>('/matches', { method: 'POST', body: JSON.stringify(body) }),
  updateMatch: (id: string, body: Partial<Match> & { allow_conflicts?: boolean }) =>
    request<Match>(`/matches/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteMatch: (id: string) =>
    request<void>(`/matches/${id}`, { method: 'DELETE' }),

  // Jugadores
  listPlayers: (tournamentId: string) =>
    request<Player[]>(`/players?tournamentId=${tournamentId}`),
  saveRoster: (teamId: string, players: Pick<Player, 'name' | 'number'>[]) =>
    request<Player[]>(`/players/team/${teamId}`, {
      method: 'PUT',
      body: JSON.stringify({ players }),
    }),

  // Goles y tarjetas
  listEvents: (tournamentId: string) =>
    request<MatchEvent[]>(`/events?tournamentId=${tournamentId}`),
  createEvent: (
    body: Pick<MatchEvent, 'match_id' | 'team_id' | 'type' | 'player_name' | 'minute'>
  ) => request<MatchEvent>('/events', { method: 'POST', body: JSON.stringify(body) }),
  deleteEvent: (id: string) => request<void>(`/events/${id}`, { method: 'DELETE' }),

  // Payments
  getPaymentsSummary: (tournamentId: string) =>
    request<PaymentsSummaryResponse>(`/payments/summary?tournamentId=${tournamentId}`),
  createPayment: (body: {
    tournament_id: string;
    team_id: string;
    amount: number;
    payment_method: string;
    paid_at?: string;
    notes?: string;
  }) => request<TeamPayment>('/payments', { method: 'POST', body: JSON.stringify(body) }),
  deletePayment: (id: string) =>
    request<void>(`/payments/${id}`, { method: 'DELETE' }),

  // Expenses (gastos del campeonato)
  createExpense: (body: {
    tournament_id: string;
    description: string;
    category?: string;
    amount: number;
    payment_method: string;
    spent_at?: string;
    notes?: string;
  }) =>
    request<TournamentExpense>('/payments/expenses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteExpense: (id: string) =>
    request<void>(`/payments/expenses/${id}`, { method: 'DELETE' }),
};
