import {
  Court,
  CourtBlackout,
  CreateCourtBlackoutInput,
  CreateCourtInput,
  CreateMatchEventInput,
  CreateMatchInput,
  CreateTeamInput,
  CreateTeamPaymentInput,
  CreateTournamentExpenseInput,
  CreateTournamentInput,
  Match,
  MatchEvent,
  Player,
  PlayerInput,
  Team,
  TeamPayment,
  Tournament,
  TournamentExpense,
  UpdateCourtInput,
  UpdateMatchInput,
  UpdateTeamInput,
  UpdateTournamentInput,
} from '../types';

export interface TournamentRepository {
  readonly mode: 'supabase' | 'local';

  // Tournaments
  listTournaments(): Promise<Tournament[]>;
  getTournament(id: string): Promise<Tournament | null>;
  createTournament(input: CreateTournamentInput): Promise<Tournament>;
  updateTournament(id: string, input: UpdateTournamentInput): Promise<Tournament | null>;
  deleteTournament(id: string): Promise<boolean>;

  // Courts
  listCourts(): Promise<Court[]>;
  getCourt(id: string): Promise<Court | null>;
  createCourt(input: CreateCourtInput): Promise<Court>;
  updateCourt(id: string, input: UpdateCourtInput): Promise<Court | null>;
  deleteCourt(id: string): Promise<boolean>;

  // Teams
  listTeams(tournamentId?: string): Promise<Team[]>;
  getTeam(id: string): Promise<Team | null>;
  createTeam(input: CreateTeamInput): Promise<Team>;
  updateTeam(id: string, input: UpdateTeamInput): Promise<Team | null>;
  deleteTeam(id: string): Promise<boolean>;

  // Matches
  listMatches(filters?: { tournamentId?: string; courtId?: string; status?: string }): Promise<Match[]>;
  getMatch(id: string): Promise<Match | null>;
  createMatch(input: CreateMatchInput): Promise<Match>;
  createMatchesBulk(inputs: CreateMatchInput[]): Promise<Match[]>;
  updateMatch(id: string, input: UpdateMatchInput): Promise<Match | null>;
  deleteMatch(id: string): Promise<boolean>;
  deleteMatchesByIds(ids: string[]): Promise<number>;
  deleteMatchesByTournament(tournamentId: string, stages?: string[]): Promise<number>;

  // Match events (goles y tarjetas)
  /** false si la base de datos aún no tiene migration_events_penalties.sql */
  supportsMatchEvents(): Promise<boolean>;
  listMatchEvents(tournamentId: string): Promise<MatchEvent[]>;
  createMatchEvent(input: CreateMatchEventInput): Promise<MatchEvent>;
  deleteMatchEvent(id: string): Promise<boolean>;

  // Players (planteles)
  supportsPlayers(): Promise<boolean>;
  listPlayers(tournamentId: string): Promise<Player[]>;
  replaceTeamPlayers(team: Team, players: PlayerInput[]): Promise<Player[]>;

  // Payments
  listPayments(filters?: { tournamentId?: string; teamId?: string }): Promise<TeamPayment[]>;
  createPayment(input: CreateTeamPaymentInput): Promise<TeamPayment>;
  deletePayment(id: string): Promise<boolean>;

  // Expenses (gastos del campeonato)
  supportsExpenses(): Promise<boolean>;
  listExpenses(tournamentId: string): Promise<TournamentExpense[]>;
  createExpense(input: CreateTournamentExpenseInput): Promise<TournamentExpense>;
  deleteExpense(id: string): Promise<boolean>;

  // Court Blackouts
  listCourtBlackouts(courtId?: string): Promise<CourtBlackout[]>;
  createCourtBlackout(input: CreateCourtBlackoutInput): Promise<CourtBlackout>;
  deleteCourtBlackout(id: string): Promise<boolean>;
}
