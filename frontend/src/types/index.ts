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
  | 'from'
  | 'until'
  | 'between'
  | 'exact'
  | 'unavailable'
  | 'afternoon'
  | 'night';

export interface TeamScheduleRule {
  day_of_week: number | null;
  specific_date?: string | null;
  preference: ScheduleRuleMode;
  time_limit: string;
  end_time?: string | null;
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

export interface StandingsResponse {
  overall: StandingRow[];
  byGroup: Record<string, StandingRow[]>;
}

export interface ScheduleConflict {
  type: 'court' | 'team' | 'availability';
  message: string;
  conflicting_match_id: string;
}

export interface HealthResponse {
  ok: boolean;
  storage: 'supabase' | 'local';
  /** true si la BD ya admite goleadores, tarjetas y penales */
  matchEvents?: boolean;
  /** true si la BD ya admite listas de jugadores */
  players?: boolean;
  timestamp: string;
}

export type MatchEventType = 'goal' | 'own_goal' | 'yellow_card' | 'red_card';

export interface MatchEvent {
  id: string;
  tournament_id: string;
  match_id: string;
  team_id: string;
  type: MatchEventType;
  player_name: string;
  minute: number | null;
  created_at: string;
}

export interface Player {
  id: string;
  tournament_id: string;
  team_id: string;
  name: string;
  number: number | null;
  created_at: string;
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

export interface PaymentsSummaryResponse {
  tournament_id: string;
  default_fee: number;
  expenses_enabled?: boolean;
  totals: {
    total_expected: number;
    total_collected: number;
    total_pending: number;
    collected_cash?: number;
    collected_transfer?: number;
    total_expenses?: number;
    expenses_cash?: number;
    expenses_transfer?: number;
    net_cash?: number;
    net_transfer?: number;
    net_total?: number;
    paid_count: number;
    partial_count: number;
    pending_count: number;
    teams_count: number;
  };
  teams: TeamPaymentSummary[];
  expenses?: TournamentExpense[];
}

export interface CourtBlackout {
  id: string;
  court_id: string | null;
  day_of_week: number | null;
  specific_date: string | null;
  start_time: string;
  end_time: string;
  reason: string;
  created_at: string;
}
