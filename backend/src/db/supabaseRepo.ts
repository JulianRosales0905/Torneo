import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
import { TournamentRepository } from './repository';

export class SupabaseRepository implements TournamentRepository {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;
  private eventsSupported = false;
  private playersSupported = false;
  private expensesSupported = false;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false },
    });
  }

  // ---- Tournaments ----
  async listTournaments(): Promise<Tournament[]> {
    const { data, error } = await this.client
      .from('tournaments')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Tournament[];
  }

  async getTournament(id: string): Promise<Tournament | null> {
    const { data, error } = await this.client
      .from('tournaments')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Tournament) || null;
  }

  async createTournament(input: CreateTournamentInput): Promise<Tournament> {
    const { data, error } = await this.client
      .from('tournaments')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Tournament;
  }

  async updateTournament(id: string, input: UpdateTournamentInput): Promise<Tournament | null> {
    const { data, error } = await this.client
      .from('tournaments')
      .update(input)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Tournament) || null;
  }

  async deleteTournament(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('tournaments')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Courts ----
  async listCourts(): Promise<Court[]> {
    const { data, error } = await this.client
      .from('courts')
      .select('*')
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as Court[];
  }

  async getCourt(id: string): Promise<Court | null> {
    const { data, error } = await this.client
      .from('courts')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Court) || null;
  }

  async createCourt(input: CreateCourtInput): Promise<Court> {
    const { data, error } = await this.client
      .from('courts')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Court;
  }

  async updateCourt(id: string, input: UpdateCourtInput): Promise<Court | null> {
    const { data, error } = await this.client
      .from('courts')
      .update(input)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Court) || null;
  }

  async deleteCourt(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('courts')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Teams ----
  async listTeams(tournamentId?: string): Promise<Team[]> {
    let query = this.client.from('teams').select('*').order('name', { ascending: true });
    if (tournamentId) {
      query = query.eq('tournament_id', tournamentId);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as Team[];
  }

  async getTeam(id: string): Promise<Team | null> {
    const { data, error } = await this.client
      .from('teams')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Team) || null;
  }

  async createTeam(input: CreateTeamInput): Promise<Team> {
    const { data, error } = await this.client
      .from('teams')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Team;
  }

  async updateTeam(id: string, input: UpdateTeamInput): Promise<Team | null> {
    const { data, error } = await this.client
      .from('teams')
      .update(input)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Team) || null;
  }

  async deleteTeam(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('teams')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Matches ----
  async listMatches(filters?: {
    tournamentId?: string;
    courtId?: string;
    status?: string;
  }): Promise<Match[]> {
    let query = this.client
      .from('matches')
      .select('*')
      .order('round_number', { ascending: true })
      .order('scheduled_at', { ascending: true, nullsFirst: false });

    if (filters?.tournamentId) query = query.eq('tournament_id', filters.tournamentId);
    if (filters?.courtId) query = query.eq('court_id', filters.courtId);
    if (filters?.status) query = query.eq('status', filters.status);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as Match[];
  }

  async getMatch(id: string): Promise<Match | null> {
    const { data, error } = await this.client
      .from('matches')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Match) || null;
  }

  async createMatch(input: CreateMatchInput): Promise<Match> {
    const { data, error } = await this.client
      .from('matches')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Match;
  }

  async createMatchesBulk(inputs: CreateMatchInput[]): Promise<Match[]> {
    if (inputs.length === 0) return [];
    const { data, error } = await this.client
      .from('matches')
      .insert(inputs)
      .select('*');
    if (error) throw new Error(error.message);
    return (data || []) as Match[];
  }

  async updateMatch(id: string, input: UpdateMatchInput): Promise<Match | null> {
    const { data, error } = await this.client
      .from('matches')
      .update(input)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Match) || null;
  }

  async deleteMatch(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('matches')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  async deleteMatchesByIds(ids: string[]): Promise<number> {
    let removed = 0;
    // Por lotes: los ids viajan en la URL y una lista muy larga sería rechazada
    for (let i = 0; i < ids.length; i += 100) {
      const { error, count } = await this.client
        .from('matches')
        .delete({ count: 'exact' })
        .in('id', ids.slice(i, i + 100));
      if (error) throw new Error(error.message);
      removed += count || 0;
    }
    return removed;
  }

  async deleteMatchesByTournament(tournamentId: string, stages?: string[]): Promise<number> {
    let query = this.client
      .from('matches')
      .delete({ count: 'exact' })
      .eq('tournament_id', tournamentId);
    if (stages && stages.length > 0) {
      query = query.in('stage', stages);
    }
    const { error, count } = await query;
    if (error) throw new Error(error.message);
    return count || 0;
  }

  // ---- Match events ----
  async supportsMatchEvents(): Promise<boolean> {
    if (this.eventsSupported) return true;
    const [events, penalties] = await Promise.all([
      this.client.from('match_events').select('id').limit(1),
      this.client.from('matches').select('home_penalties').limit(1),
    ]);
    this.eventsSupported = !events.error && !penalties.error;
    return this.eventsSupported;
  }

  async listMatchEvents(tournamentId: string): Promise<MatchEvent[]> {
    const { data, error } = await this.client
      .from('match_events')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as MatchEvent[];
  }

  async createMatchEvent(input: CreateMatchEventInput): Promise<MatchEvent> {
    const { data, error } = await this.client
      .from('match_events')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as MatchEvent;
  }

  async deleteMatchEvent(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('match_events')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Players ----
  async supportsPlayers(): Promise<boolean> {
    if (this.playersSupported) return true;
    const { error } = await this.client.from('players').select('id').limit(1);
    this.playersSupported = !error;
    return this.playersSupported;
  }

  async listPlayers(tournamentId: string): Promise<Player[]> {
    const { data, error } = await this.client
      .from('players')
      .select('*')
      .eq('tournament_id', tournamentId);
    if (error) throw new Error(error.message);
    return (data || []) as Player[];
  }

  async replaceTeamPlayers(team: Team, players: PlayerInput[]): Promise<Player[]> {
    const previous = await this.client.from('players').select('id').eq('team_id', team.id);
    if (previous.error) throw new Error(previous.error.message);

    // Primero se guarda la lista nueva: si falla, la anterior sigue intacta
    let created: Player[] = [];
    if (players.length > 0) {
      const { data, error } = await this.client
        .from('players')
        .insert(players.map((p) => ({ ...p, team_id: team.id, tournament_id: team.tournament_id })))
        .select('*');
      if (error) throw new Error(error.message);
      created = (data || []) as Player[];
    }
    const oldIds = previous.data.map((p) => p.id as string);
    if (oldIds.length > 0) {
      const { error } = await this.client.from('players').delete().in('id', oldIds);
      if (error) throw new Error(error.message);
    }
    return created;
  }

  // ---- Payments ----
  async listPayments(filters?: { tournamentId?: string; teamId?: string }): Promise<TeamPayment[]> {
    let query = this.client
      .from('team_payments')
      .select('*')
      .order('paid_at', { ascending: false });
    if (filters?.tournamentId) query = query.eq('tournament_id', filters.tournamentId);
    if (filters?.teamId) query = query.eq('team_id', filters.teamId);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return ((data || []) as TeamPayment[]).map((p) => ({
      ...p,
      amount: Number(p.amount),
    }));
  }

  async createPayment(input: CreateTeamPaymentInput): Promise<TeamPayment> {
    const { data, error } = await this.client
      .from('team_payments')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const row = data as TeamPayment;
    return { ...row, amount: Number(row.amount) };
  }

  async deletePayment(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('team_payments')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Expenses ----
  async supportsExpenses(): Promise<boolean> {
    if (this.expensesSupported) return true;
    const { error } = await this.client.from('tournament_expenses').select('id').limit(1);
    this.expensesSupported = !error;
    return this.expensesSupported;
  }

  async listExpenses(tournamentId: string): Promise<TournamentExpense[]> {
    const supported = await this.supportsExpenses();
    if (!supported) return [];
    const { data, error } = await this.client
      .from('tournament_expenses')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('spent_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data || []) as TournamentExpense[]).map((e) => ({
      ...e,
      amount: Number(e.amount),
    }));
  }

  async createExpense(input: CreateTournamentExpenseInput): Promise<TournamentExpense> {
    const { data, error } = await this.client
      .from('tournament_expenses')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const row = data as TournamentExpense;
    return { ...row, amount: Number(row.amount) };
  }

  async deleteExpense(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('tournament_expenses')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }

  // ---- Court Blackouts ----
  async listCourtBlackouts(courtId?: string): Promise<CourtBlackout[]> {
    let query = this.client
      .from('court_blackouts')
      .select('*')
      .order('created_at', { ascending: false });
    if (courtId) {
      query = query.or(`court_id.eq.${courtId},court_id.is.null`);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as CourtBlackout[];
  }

  async createCourtBlackout(input: CreateCourtBlackoutInput): Promise<CourtBlackout> {
    const { data, error } = await this.client
      .from('court_blackouts')
      .insert(input)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as CourtBlackout;
  }

  async deleteCourtBlackout(id: string): Promise<boolean> {
    const { error, count } = await this.client
      .from('court_blackouts')
      .delete({ count: 'exact' })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return (count || 0) > 0;
  }
}
