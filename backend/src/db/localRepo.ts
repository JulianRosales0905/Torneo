import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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

interface LocalDatabase {
  tournaments: Tournament[];
  courts: Court[];
  teams: Team[];
  matches: Match[];
  payments: TeamPayment[];
  expenses: TournamentExpense[];
  court_blackouts: CourtBlackout[];
  match_events: MatchEvent[];
  players: Player[];
}

function buildSeedData(): LocalDatabase {
  const now = new Date().toISOString();
  const baseDate = new Date();
  baseDate.setHours(18, 0, 0, 0);

  const isoAt = (dayOffset: number, hour: number, minute = 0) => {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const c1 = '11111111-1111-1111-1111-111111111101';
  const c2 = '11111111-1111-1111-1111-111111111102';
  const c3 = '11111111-1111-1111-1111-111111111103';

  const t1 = '22222222-2222-2222-2222-222222222201';
  const t2 = '22222222-2222-2222-2222-222222222202';

  const teams: Team[] = [
    // Torneo 1: Liga Todos contra Todos (6 equipos)
    { id: '33333333-3333-3333-3333-333333333301', tournament_id: t1, name: 'Atlético Central', short_name: 'ATC', group_name: null, color: '#10b981', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '33333333-3333-3333-3333-333333333302', tournament_id: t1, name: 'Deportivo Rayo', short_name: 'RAY', group_name: null, color: '#3b82f6', registration_fee: null, time_preference: 'night', time_limit: '18:00', created_at: now, updated_at: now },
    { id: '33333333-3333-3333-3333-333333333303', tournament_id: t1, name: 'Real Barrio', short_name: 'RBA', group_name: null, color: '#f59e0b', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '33333333-3333-3333-3333-333333333304', tournament_id: t1, name: 'Unión del Sur', short_name: 'UDS', group_name: null, color: '#ef4444', registration_fee: null, time_preference: 'afternoon', time_limit: '16:00', created_at: now, updated_at: now },
    { id: '33333333-3333-3333-3333-333333333305', tournament_id: t1, name: 'Furia FC', short_name: 'FUR', group_name: null, color: '#8b5cf6', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '33333333-3333-3333-3333-333333333306', tournament_id: t1, name: 'Sporting Norte', short_name: 'SPN', group_name: null, color: '#06b6d4', registration_fee: null, time_preference: 'night', time_limit: '19:00', created_at: now, updated_at: now },

    // Torneo 2: Grupos + Playoffs (8 equipos, 2 grupos)
    { id: '44444444-4444-4444-4444-444444444401', tournament_id: t2, name: 'Halcones FC', short_name: 'HAL', group_name: 'Grupo A', color: '#10b981', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444402', tournament_id: t2, name: 'Leones del Valle', short_name: 'LEO', group_name: 'Grupo A', color: '#f59e0b', registration_fee: null, time_preference: 'night', time_limit: '18:00', created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444403', tournament_id: t2, name: 'Titanes Futsal', short_name: 'TIT', group_name: 'Grupo A', color: '#3b82f6', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444404', tournament_id: t2, name: 'Estrella Roja', short_name: 'EST', group_name: 'Grupo A', color: '#ef4444', registration_fee: null, time_preference: 'afternoon', time_limit: '16:00', created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444405', tournament_id: t2, name: 'Cóndores Club', short_name: 'CON', group_name: 'Grupo B', color: '#8b5cf6', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444406', tournament_id: t2, name: 'Pumas Futsal', short_name: 'PUM', group_name: 'Grupo B', color: '#06b6d4', registration_fee: null, time_preference: 'night', time_limit: '19:00', created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444407', tournament_id: t2, name: 'Racing Ciudad', short_name: 'RAC', group_name: 'Grupo B', color: '#ec4899', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
    { id: '44444444-4444-4444-4444-444444444408', tournament_id: t2, name: 'Huracán FC', short_name: 'HUR', group_name: 'Grupo B', color: '#14b8a6', registration_fee: null, time_preference: 'any', time_limit: null, created_at: now, updated_at: now },
  ];

  const matches: Match[] = [
    // Fecha 1 - Finalizada
    {
      id: '55555555-5555-5555-5555-555555555501',
      tournament_id: t1,
      home_team_id: teams[0].id,
      away_team_id: teams[1].id,
      court_id: c1,
      scheduled_at: isoAt(-2, 18, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 1,
      bracket_slot: null,
      home_score: 3,
      away_score: 1,
      status: 'finished',
      notes: 'Partido inaugural',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555502',
      tournament_id: t1,
      home_team_id: teams[2].id,
      away_team_id: teams[3].id,
      court_id: c2,
      scheduled_at: isoAt(-2, 19, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 1,
      bracket_slot: null,
      home_score: 2,
      away_score: 2,
      status: 'finished',
      notes: '',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555503',
      tournament_id: t1,
      home_team_id: teams[4].id,
      away_team_id: teams[5].id,
      court_id: c1,
      scheduled_at: isoAt(-2, 20, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 1,
      bracket_slot: null,
      home_score: 4,
      away_score: 2,
      status: 'finished',
      notes: '',
      created_at: now,
      updated_at: now,
    },
    // Fecha 2 - Finalizada
    {
      id: '55555555-5555-5555-5555-555555555504',
      tournament_id: t1,
      home_team_id: teams[0].id,
      away_team_id: teams[2].id,
      court_id: c1,
      scheduled_at: isoAt(-1, 18, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 2,
      bracket_slot: null,
      home_score: 2,
      away_score: 0,
      status: 'finished',
      notes: '',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555505',
      tournament_id: t1,
      home_team_id: teams[1].id,
      away_team_id: teams[4].id,
      court_id: c2,
      scheduled_at: isoAt(-1, 19, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 2,
      bracket_slot: null,
      home_score: 3,
      away_score: 3,
      status: 'finished',
      notes: 'Gran partido',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555506',
      tournament_id: t1,
      home_team_id: teams[3].id,
      away_team_id: teams[5].id,
      court_id: c3,
      scheduled_at: isoAt(-1, 20, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 2,
      bracket_slot: null,
      home_score: 1,
      away_score: 0,
      status: 'finished',
      notes: '',
      created_at: now,
      updated_at: now,
    },
    // Fecha 3 - Programada (hoy y mañana)
    {
      id: '55555555-5555-5555-5555-555555555507',
      tournament_id: t1,
      home_team_id: teams[0].id,
      away_team_id: teams[4].id,
      court_id: c1,
      scheduled_at: isoAt(0, 19, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 3,
      bracket_slot: null,
      home_score: null,
      away_score: null,
      status: 'scheduled',
      notes: 'Duelo de punteros',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555508',
      tournament_id: t1,
      home_team_id: teams[1].id,
      away_team_id: teams[3].id,
      court_id: c2,
      scheduled_at: isoAt(0, 20, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 3,
      bracket_slot: null,
      home_score: null,
      away_score: null,
      status: 'scheduled',
      notes: '',
      created_at: now,
      updated_at: now,
    },
    {
      id: '55555555-5555-5555-5555-555555555509',
      tournament_id: t1,
      home_team_id: teams[2].id,
      away_team_id: teams[5].id,
      court_id: c3,
      scheduled_at: isoAt(1, 18, 0),
      duration_minutes: 60,
      stage: 'league',
      group_name: null,
      round_number: 3,
      bracket_slot: null,
      home_score: null,
      away_score: null,
      status: 'scheduled',
      notes: '',
      created_at: now,
      updated_at: now,
    },
  ];

  return {
    tournaments: [
      {
        id: t1,
        name: 'Liga Verano Futsal 2026',
        sport: 'futbol',
        format: 'league',
        points_win: 3,
        points_draw: 1,
        points_loss: 0,
        match_duration_minutes: 60,
        registration_fee: 100,
        num_groups: 2,
        teams_per_group: 4,
        qualifiers_per_group: 2,
        playoff_single_leg: true,
        status: 'active',
        start_date: now.slice(0, 10),
        created_at: now,
        updated_at: now,
      },
      {
        id: t2,
        name: 'Copa Relámpago (Grupos + Playoffs)',
        sport: 'futbol',
        format: 'groups_playoffs',
        points_win: 3,
        points_draw: 1,
        points_loss: 0,
        match_duration_minutes: 50,
        registration_fee: 80,
        num_groups: 2,
        teams_per_group: 4,
        qualifiers_per_group: 2,
        playoff_single_leg: true,
        status: 'active',
        start_date: now.slice(0, 10),
        created_at: now,
        updated_at: now,
      },
    ],
    courts: [
      { id: c1, name: 'Cancha 1 - Principal', location: 'Complejo Norte', surface: 'Césped sintético F7', is_active: true, created_at: now, updated_at: now },
      { id: c2, name: 'Cancha 2 - Techada', location: 'Complejo Norte', surface: 'Piso Futsal', is_active: true, created_at: now, updated_at: now },
      { id: c3, name: 'Cancha 3 - Sur', location: 'Complejo Sur', surface: 'Césped sintético F5', is_active: true, created_at: now, updated_at: now },
    ],
    teams,
    matches,
    payments: [],
    expenses: [],
    court_blackouts: [],
    match_events: [],
    players: [],
  };
}

export class LocalRepository implements TournamentRepository {
  readonly mode = 'local' as const;
  private filePath: string;
  private db: LocalDatabase;

  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'local-db.json');

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
        this.db = {
          tournaments: parsed.tournaments || [],
          courts: parsed.courts || [],
          teams: parsed.teams || [],
          matches: parsed.matches || [],
          payments: parsed.payments || [],
          expenses: parsed.expenses || [],
          court_blackouts: parsed.court_blackouts || [],
          match_events: parsed.match_events || [],
          players: parsed.players || [],
        };
      } catch {
        this.db = buildSeedData();
        this.persist();
      }
    } else {
      this.db = buildSeedData();
      this.persist();
    }
  }

  private persist(): void {
    fs.writeFileSync(this.filePath, JSON.stringify(this.db, null, 2), 'utf-8');
  }

  // ---- Tournaments ----
  async listTournaments(): Promise<Tournament[]> {
    return [...this.db.tournaments].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getTournament(id: string): Promise<Tournament | null> {
    return this.db.tournaments.find((t) => t.id === id) || null;
  }

  async createTournament(input: CreateTournamentInput): Promise<Tournament> {
    const now = new Date().toISOString();
    const record: Tournament = {
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    this.db.tournaments.push(record);
    this.persist();
    return record;
  }

  async updateTournament(id: string, input: UpdateTournamentInput): Promise<Tournament | null> {
    const idx = this.db.tournaments.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    this.db.tournaments[idx] = {
      ...this.db.tournaments[idx],
      ...input,
      updated_at: new Date().toISOString(),
    };
    this.persist();
    return this.db.tournaments[idx];
  }

  async deleteTournament(id: string): Promise<boolean> {
    const before = this.db.tournaments.length;
    this.db.tournaments = this.db.tournaments.filter((t) => t.id !== id);
    if (this.db.tournaments.length === before) return false;
    this.db.teams = this.db.teams.filter((t) => t.tournament_id !== id);
    this.db.matches = this.db.matches.filter((m) => m.tournament_id !== id);
    this.db.payments = this.db.payments.filter((p) => p.tournament_id !== id);
    this.db.match_events = this.db.match_events.filter((e) => e.tournament_id !== id);
    this.db.players = this.db.players.filter((p) => p.tournament_id !== id);
    this.persist();
    return true;
  }

  // ---- Courts ----
  async listCourts(): Promise<Court[]> {
    return [...this.db.courts].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getCourt(id: string): Promise<Court | null> {
    return this.db.courts.find((c) => c.id === id) || null;
  }

  async createCourt(input: CreateCourtInput): Promise<Court> {
    const now = new Date().toISOString();
    const record: Court = {
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    this.db.courts.push(record);
    this.persist();
    return record;
  }

  async updateCourt(id: string, input: UpdateCourtInput): Promise<Court | null> {
    const idx = this.db.courts.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    this.db.courts[idx] = {
      ...this.db.courts[idx],
      ...input,
      updated_at: new Date().toISOString(),
    };
    this.persist();
    return this.db.courts[idx];
  }

  async deleteCourt(id: string): Promise<boolean> {
    const before = this.db.courts.length;
    this.db.courts = this.db.courts.filter((c) => c.id !== id);
    if (this.db.courts.length === before) return false;
    // Set court_id to null on matches using this court
    this.db.matches = this.db.matches.map((m) =>
      m.court_id === id ? { ...m, court_id: null, updated_at: new Date().toISOString() } : m
    );
    this.persist();
    return true;
  }

  // ---- Teams ----
  async listTeams(tournamentId?: string): Promise<Team[]> {
    const list = tournamentId
      ? this.db.teams.filter((t) => t.tournament_id === tournamentId)
      : [...this.db.teams];
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTeam(id: string): Promise<Team | null> {
    return this.db.teams.find((t) => t.id === id) || null;
  }

  async createTeam(input: CreateTeamInput): Promise<Team> {
    const now = new Date().toISOString();
    const record: Team = {
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    this.db.teams.push(record);
    this.persist();
    return record;
  }

  async updateTeam(id: string, input: UpdateTeamInput): Promise<Team | null> {
    const idx = this.db.teams.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    this.db.teams[idx] = {
      ...this.db.teams[idx],
      ...input,
      updated_at: new Date().toISOString(),
    };
    this.persist();
    return this.db.teams[idx];
  }

  async deleteTeam(id: string): Promise<boolean> {
    const before = this.db.teams.length;
    this.db.teams = this.db.teams.filter((t) => t.id !== id);
    if (this.db.teams.length === before) return false;
    this.db.matches = this.db.matches.map((m) => ({
      ...m,
      home_team_id: m.home_team_id === id ? null : m.home_team_id,
      away_team_id: m.away_team_id === id ? null : m.away_team_id,
    }));
    this.db.payments = this.db.payments.filter((p) => p.team_id !== id);
    this.db.match_events = this.db.match_events.filter((e) => e.team_id !== id);
    this.db.players = this.db.players.filter((p) => p.team_id !== id);
    this.persist();
    return true;
  }

  // ---- Matches ----
  async listMatches(filters?: {
    tournamentId?: string;
    courtId?: string;
    status?: string;
  }): Promise<Match[]> {
    let list = [...this.db.matches];
    if (filters?.tournamentId) list = list.filter((m) => m.tournament_id === filters.tournamentId);
    if (filters?.courtId) list = list.filter((m) => m.court_id === filters.courtId);
    if (filters?.status) list = list.filter((m) => m.status === filters.status);

    return list.sort((a, b) => {
      if (a.round_number !== b.round_number) return a.round_number - b.round_number;
      if (a.scheduled_at && b.scheduled_at) return a.scheduled_at.localeCompare(b.scheduled_at);
      if (a.scheduled_at) return -1;
      if (b.scheduled_at) return 1;
      return (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0);
    });
  }

  async getMatch(id: string): Promise<Match | null> {
    return this.db.matches.find((m) => m.id === id) || null;
  }

  async createMatch(input: CreateMatchInput): Promise<Match> {
    const now = new Date().toISOString();
    const record: Match = {
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    this.db.matches.push(record);
    this.persist();
    return record;
  }

  async createMatchesBulk(inputs: CreateMatchInput[]): Promise<Match[]> {
    const now = new Date().toISOString();
    const records: Match[] = inputs.map((input) => ({
      ...input,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    }));
    this.db.matches.push(...records);
    this.persist();
    return records;
  }

  async updateMatch(id: string, input: UpdateMatchInput): Promise<Match | null> {
    const idx = this.db.matches.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    this.db.matches[idx] = {
      ...this.db.matches[idx],
      ...input,
      updated_at: new Date().toISOString(),
    };
    this.persist();
    return this.db.matches[idx];
  }

  async deleteMatch(id: string): Promise<boolean> {
    const before = this.db.matches.length;
    this.db.matches = this.db.matches.filter((m) => m.id !== id);
    if (this.db.matches.length === before) return false;
    this.dropOrphanEvents();
    this.persist();
    return true;
  }

  private dropOrphanEvents(): void {
    const ids = new Set(this.db.matches.map((m) => m.id));
    this.db.match_events = this.db.match_events.filter((e) => ids.has(e.match_id));
  }

  async deleteMatchesByIds(ids: string[]): Promise<number> {
    const toDelete = new Set(ids);
    const before = this.db.matches.length;
    this.db.matches = this.db.matches.filter((m) => !toDelete.has(m.id));
    this.dropOrphanEvents();
    this.persist();
    return before - this.db.matches.length;
  }

  async deleteMatchesByTournament(tournamentId: string, stages?: string[]): Promise<number> {
    const before = this.db.matches.length;
    this.db.matches = this.db.matches.filter((m) => {
      if (m.tournament_id !== tournamentId) return true;
      if (stages && stages.length > 0) {
        return !stages.includes(m.stage);
      }
      return false;
    });
    const removed = before - this.db.matches.length;
    this.dropOrphanEvents();
    if (removed > 0) this.persist();
    return removed;
  }

  // ---- Match events ----
  async supportsMatchEvents(): Promise<boolean> {
    return true;
  }

  async listMatchEvents(tournamentId: string): Promise<MatchEvent[]> {
    return this.db.match_events.filter((e) => e.tournament_id === tournamentId);
  }

  async createMatchEvent(input: CreateMatchEventInput): Promise<MatchEvent> {
    const record: MatchEvent = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    this.db.match_events.push(record);
    this.persist();
    return record;
  }

  async deleteMatchEvent(id: string): Promise<boolean> {
    const before = this.db.match_events.length;
    this.db.match_events = this.db.match_events.filter((e) => e.id !== id);
    if (this.db.match_events.length === before) return false;
    this.persist();
    return true;
  }

  // ---- Players ----
  async supportsPlayers(): Promise<boolean> {
    return true;
  }

  async listPlayers(tournamentId: string): Promise<Player[]> {
    return this.db.players.filter((p) => p.tournament_id === tournamentId);
  }

  async replaceTeamPlayers(team: Team, players: PlayerInput[]): Promise<Player[]> {
    const now = new Date().toISOString();
    const records: Player[] = players.map((p) => ({
      ...p,
      id: crypto.randomUUID(),
      tournament_id: team.tournament_id,
      team_id: team.id,
      created_at: now,
    }));
    this.db.players = [...this.db.players.filter((p) => p.team_id !== team.id), ...records];
    this.persist();
    return records;
  }

  // ---- Payments ----
  async listPayments(filters?: { tournamentId?: string; teamId?: string }): Promise<TeamPayment[]> {
    let list = [...this.db.payments];
    if (filters?.tournamentId) list = list.filter((p) => p.tournament_id === filters.tournamentId);
    if (filters?.teamId) list = list.filter((p) => p.team_id === filters.teamId);
    return list.sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  }

  async createPayment(input: CreateTeamPaymentInput): Promise<TeamPayment> {
    const record: TeamPayment = {
      ...input,
      id: crypto.randomUUID(),
      amount: Number(input.amount),
      created_at: new Date().toISOString(),
    };
    this.db.payments.push(record);
    this.persist();
    return record;
  }

  async deletePayment(id: string): Promise<boolean> {
    const before = this.db.payments.length;
    this.db.payments = this.db.payments.filter((p) => p.id !== id);
    if (this.db.payments.length === before) return false;
    this.persist();
    return true;
  }

  // ---- Expenses ----
  async supportsExpenses(): Promise<boolean> {
    return true;
  }

  async listExpenses(tournamentId: string): Promise<TournamentExpense[]> {
    const list = (this.db.expenses || []).filter((e) => e.tournament_id === tournamentId);
    return list.sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  }

  async createExpense(input: CreateTournamentExpenseInput): Promise<TournamentExpense> {
    if (!this.db.expenses) this.db.expenses = [];
    const record: TournamentExpense = {
      ...input,
      id: crypto.randomUUID(),
      amount: Number(input.amount),
      created_at: new Date().toISOString(),
    };
    this.db.expenses.push(record);
    this.persist();
    return record;
  }

  async deleteExpense(id: string): Promise<boolean> {
    if (!this.db.expenses) return false;
    const before = this.db.expenses.length;
    this.db.expenses = this.db.expenses.filter((e) => e.id !== id);
    if (this.db.expenses.length === before) return false;
    this.persist();
    return true;
  }

  // ---- Court Blackouts ----
  async listCourtBlackouts(courtId?: string): Promise<CourtBlackout[]> {
    const list = courtId
      ? this.db.court_blackouts.filter((b) => b.court_id === courtId || b.court_id === null)
      : [...this.db.court_blackouts];
    return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async createCourtBlackout(input: CreateCourtBlackoutInput): Promise<CourtBlackout> {
    const record: CourtBlackout = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    this.db.court_blackouts.push(record);
    this.persist();
    return record;
  }

  async deleteCourtBlackout(id: string): Promise<boolean> {
    const before = this.db.court_blackouts.length;
    this.db.court_blackouts = this.db.court_blackouts.filter((b) => b.id !== id);
    if (this.db.court_blackouts.length === before) return false;
    this.persist();
    return true;
  }
}
