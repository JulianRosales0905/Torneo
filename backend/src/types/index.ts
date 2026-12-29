export type TournamentFormat = 'league' | 'knockout' | 'groups_playoffs';
export type TournamentStatus = 'draft' | 'active' | 'finished';

export type MatchStage =
  | 'league'
  | 'group'
  | 'round_of_16'
  | 'quarterfinal'
  | 'semifinal'
  | 'third_place'
  | 'final';

export type MatchStatus = 'scheduled' | 'in_progress' | 'finished' | 'postponed';
export type TeamTimePreference = 'any' | 'afternoon' | 'night';

export type ScheduleRuleMode =
  | 'from'        // solo desde time_limit en adelante (>=)
  | 'until'       // solo hasta time_limit (<=)
  | 'between'     // solo entre time_limit y end_time
  | 'exact'       // solo a la hora exacta time_limit
  | 'unavailable' // no puede jugar (todo el dia si !time_limit, o entre time_limit y end_time)
  | 'afternoon'   // legacy alias de 'until'
  | 'night';      // legacy alias de 'from'

export interface TeamScheduleRule {
  day_of_week: number | null; // 0=Dom..6=Sab, null=todos los dias
  specific_date?: string | null; // YYYY-MM-DD opcional
  preference: ScheduleRuleMode;
  time_limit: string; // HH:MM (o '' si unavailable todo el dia)
  end_time?: string | null; // HH:MM (para 'between' o 'unavailable' por rango)
}

export interface Tournament {
  id: string;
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
  start_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface Court {
  id: string;
  name: string;
  location: string;
  surface: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Team {
  id: string;
  tournament_id: string;
  name: string;
  short_name: string;
  group_name: string | null;
  color: string;
  registration_fee: number | null;
  time_preference: TeamTimePreference;
  time_limit: string | null;
  schedule_rules?: TeamScheduleRule[];
  created_at: string;
  updated_at: string;
}

export interface Match {
  id: string;
  tournament_id: string;
  home_team_id: string | null;
  away_team_id: string | null;
  court_id: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  stage: MatchStage;
  group_name: string | null;
  round_number: number;
  bracket_slot: number | null;
  home_score: number | null;
  away_score: number | null;
  // Opcionales: requieren supabase/migration_events_penalties.sql
  home_penalties?: number | null;
  away_penalties?: number | null;
  status: MatchStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StandingRow {
  position: number;
  team_id: string;
  team_name: string;
  short_name: string;
  color: string;
  group_name: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  form: ('W' | 'D' | 'L')[];
}

export interface ScheduleConflict {
  type: 'court' | 'team' | 'availability';
  message: string;
  conflicting_match_id: string;
}

export interface TeamPayment {
  id: string;
  tournament_id: string;
  team_id: string;
  amount: number;
  payment_method: string;
  paid_at: string;
  notes: string;
  created_at: string;
}

export type MatchEventType = 'goal' | 'own_goal' | 'yellow_card' | 'red_card';

export interface MatchEvent {
  id: string;
  tournament_id: string;
  match_id: string;
  team_id: string; // equipo del jugador (en autogol, el equipo que lo comete)
  type: MatchEventType;
  player_name: string;
  minute: number | null;
  created_at: string;
}

export type CreateMatchEventInput = Omit<MatchEvent, 'id' | 'created_at'>;

export interface Player {
  id: string;
  tournament_id: string;
  team_id: string;
  name: string;
  number: number | null; // dorsal
  created_at: string;
}

export type PlayerInput = Pick<Player, 'name' | 'number'>;

export type PaymentStatus = 'paid' | 'partial' | 'pending' | 'exempt';

export interface TeamPaymentSummary {
  team_id: string;
  team_name: string;
  short_name: string;
  color: string;
  group_name: string | null;
  fee: number;
  total_paid: number;
  balance: number;
  status: PaymentStatus;
  payments: TeamPayment[];
}

export type CreateTeamPaymentInput = Omit<TeamPayment, 'id' | 'created_at'>;

export interface TournamentExpense {
  id: string;
  tournament_id: string;
  description: string;
  category: string;
  amount: number;
  payment_method: string;
  spent_at: string;
  notes: string;
  created_at: string;
}

export type CreateTournamentExpenseInput = Omit<TournamentExpense, 'id' | 'created_at'>;

export interface CourtBlackout {
  id: string;
  court_id: string | null; // null = todas las canchas
  day_of_week: number | null; // 0=Dom..6=Sab, null=todos los dias
  specific_date: string | null; // YYYY-MM-DD
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  reason: string;
  created_at: string;
}

export type CreateCourtBlackoutInput = Omit<CourtBlackout, 'id' | 'created_at'>;

export type CreateTournamentInput = Omit<Tournament, 'id' | 'created_at' | 'updated_at'>;
export type UpdateTournamentInput = Partial<CreateTournamentInput>;

export type CreateCourtInput = Omit<Court, 'id' | 'created_at' | 'updated_at'>;
export type UpdateCourtInput = Partial<CreateCourtInput>;

export type CreateTeamInput = Omit<Team, 'id' | 'created_at' | 'updated_at'>;
export type UpdateTeamInput = Partial<Omit<CreateTeamInput, 'tournament_id'>>;

export type CreateMatchInput = Omit<Match, 'id' | 'created_at' | 'updated_at'>;
export type UpdateMatchInput = Partial<Omit<CreateMatchInput, 'tournament_id'>>;
