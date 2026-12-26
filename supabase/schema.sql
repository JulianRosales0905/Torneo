-- ============================================================================
-- TorneoPro - Esquema PostgreSQL para Supabase
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- Extensiones útiles
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLA: tournaments (Torneos)
-- Soporta formatos configurables:
--   - 'league'          : Todos contra todos (Liga)
--   - 'knockout'        : Eliminación directa (Llaves / Playoffs)
--   - 'groups_playoffs' : Fase de grupos + Eliminación directa
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sport TEXT NOT NULL DEFAULT 'futbol',
  format TEXT NOT NULL DEFAULT 'league'
    CHECK (format IN ('league', 'knockout', 'groups_playoffs')),
  points_win INTEGER NOT NULL DEFAULT 3,
  points_draw INTEGER NOT NULL DEFAULT 1,
  points_loss INTEGER NOT NULL DEFAULT 0,
  match_duration_minutes INTEGER NOT NULL DEFAULT 60,
  registration_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  num_groups INTEGER NOT NULL DEFAULT 2,
  teams_per_group INTEGER NOT NULL DEFAULT 4,
  qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
  playoff_single_leg BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('draft', 'active', 'finished')),
  start_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. TABLA: courts (Canchas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.courts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  surface TEXT NOT NULL DEFAULT 'Césped sintético',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. TABLA: teams (Equipos por torneo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL DEFAULT '',
  group_name TEXT, -- Ej: 'Grupo A', 'Grupo B' (para formato groups_playoffs)
  color TEXT NOT NULL DEFAULT '#10b981',
  registration_fee NUMERIC(10, 2), -- NULL usa el costo del torneo
  time_preference TEXT NOT NULL DEFAULT 'any'
    CHECK (time_preference IN ('any', 'afternoon', 'night')),
  time_limit TEXT, -- Formato 'HH:MM'
  schedule_rules JSONB NOT NULL DEFAULT '[]'::jsonb, -- Excepciones por día/fecha
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_teams_tournament_id ON public.teams(tournament_id);

-- ============================================================================
-- 4. TABLA: matches (Partidos / Cruces)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  home_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  away_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  court_id UUID REFERENCES public.courts(id) ON DELETE SET NULL,
  scheduled_at TIMESTAMPTZ,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  stage TEXT NOT NULL DEFAULT 'league'
    CHECK (stage IN ('league', 'group', 'round_of_16', 'quarterfinal', 'semifinal', 'third_place', 'final')),
  group_name TEXT,
  round_number INTEGER NOT NULL DEFAULT 1,
  bracket_slot INTEGER, -- Posición dentro de la llave eliminatoria
  home_score INTEGER,
  away_score INTEGER,
  home_penalties INTEGER, -- Solo en llaves empatadas
  away_penalties INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'in_progress', 'finished', 'postponed')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_different_teams CHECK (
    home_team_id IS NULL OR away_team_id IS NULL OR home_team_id <> away_team_id
  )
);

CREATE INDEX IF NOT EXISTS idx_matches_tournament_id ON public.matches(tournament_id);
CREATE INDEX IF NOT EXISTS idx_matches_court_scheduled ON public.matches(court_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_matches_stage ON public.matches(tournament_id, stage, round_number);

-- ============================================================================
-- 5. TRIGGER: actualización automática de updated_at
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tournaments_updated_at ON public.tournaments;
CREATE TRIGGER trg_tournaments_updated_at
  BEFORE UPDATE ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_courts_updated_at ON public.courts;
CREATE TRIGGER trg_courts_updated_at
  BEFORE UPDATE ON public.courts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_teams_updated_at ON public.teams;
CREATE TRIGGER trg_teams_updated_at
  BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_matches_updated_at ON public.matches;
CREATE TRIGGER trg_matches_updated_at
  BEFORE UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. VISTA SQL: tournament_standings (Tabla de posiciones en tiempo real)
-- Calcula PJ, PG, PE, PP, GF, GC, DG y Puntos según reglas de cada torneo.
-- Solo cuenta partidos finalizados de fase 'league' o 'group'.
-- ============================================================================
CREATE OR REPLACE VIEW public.tournament_standings AS
WITH finished_matches AS (
  SELECT
    m.tournament_id,
    m.group_name,
    m.home_team_id AS team_id,
    m.home_score AS goals_for,
    m.away_score AS goals_against,
    CASE WHEN m.home_score > m.away_score THEN 1 ELSE 0 END AS won,
    CASE WHEN m.home_score = m.away_score THEN 1 ELSE 0 END AS drawn,
    CASE WHEN m.home_score < m.away_score THEN 1 ELSE 0 END AS lost
  FROM public.matches m
  WHERE m.status = 'finished'
    AND m.stage IN ('league', 'group')
    AND m.home_team_id IS NOT NULL
    AND m.home_score IS NOT NULL
    AND m.away_score IS NOT NULL

  UNION ALL

  SELECT
    m.tournament_id,
    m.group_name,
    m.away_team_id AS team_id,
    m.away_score AS goals_for,
    m.home_score AS goals_against,
    CASE WHEN m.away_score > m.home_score THEN 1 ELSE 0 END AS won,
    CASE WHEN m.away_score = m.home_score THEN 1 ELSE 0 END AS drawn,
    CASE WHEN m.away_score < m.home_score THEN 1 ELSE 0 END AS lost
  FROM public.matches m
  WHERE m.status = 'finished'
    AND m.stage IN ('league', 'group')
    AND m.away_team_id IS NOT NULL
    AND m.home_score IS NOT NULL
    AND m.away_score IS NOT NULL
)
SELECT
  t.tournament_id,
  t.id AS team_id,
  t.name AS team_name,
  t.short_name,
  t.color,
  t.group_name,
  COALESCE(COUNT(fm.team_id), 0)::INTEGER AS played,
  COALESCE(SUM(fm.won), 0)::INTEGER AS won,
  COALESCE(SUM(fm.drawn), 0)::INTEGER AS drawn,
  COALESCE(SUM(fm.lost), 0)::INTEGER AS lost,
  COALESCE(SUM(fm.goals_for), 0)::INTEGER AS goals_for,
  COALESCE(SUM(fm.goals_against), 0)::INTEGER AS goals_against,
  COALESCE(SUM(fm.goals_for - fm.goals_against), 0)::INTEGER AS goal_difference,
  (
    COALESCE(SUM(fm.won), 0) * tr.points_win +
    COALESCE(SUM(fm.drawn), 0) * tr.points_draw +
    COALESCE(SUM(fm.lost), 0) * tr.points_loss
  )::INTEGER AS points
FROM public.teams t
JOIN public.tournaments tr ON tr.id = t.tournament_id
LEFT JOIN finished_matches fm
  ON fm.team_id = t.id AND fm.tournament_id = t.tournament_id
GROUP BY
  t.tournament_id, t.id, t.name, t.short_name, t.color, t.group_name,
  tr.points_win, tr.points_draw, tr.points_loss
ORDER BY
  t.group_name NULLS FIRST,
  points DESC,
  goal_difference DESC,
  goals_for DESC,
  t.name ASC;

-- ============================================================================
-- 7. TABLA: team_payments (Pagos / Abonos de inscripción)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.team_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'Efectivo',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_team_payments_tournament ON public.team_payments(tournament_id);
CREATE INDEX IF NOT EXISTS idx_team_payments_team ON public.team_payments(team_id);

-- ============================================================================
-- 8. TABLA: court_blackouts (Horarios no disponibles de canchas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.court_blackouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  court_id UUID REFERENCES public.courts(id) ON DELETE CASCADE,
  day_of_week INTEGER CHECK (day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)),
  specific_date DATE,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_court_blackouts_court ON public.court_blackouts(court_id);

-- ============================================================================
-- 9. TABLA: match_events (Goles, autogoles y tarjetas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('goal', 'own_goal', 'yellow_card', 'red_card')),
  player_name TEXT NOT NULL,
  minute INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_match_events_tournament ON public.match_events(tournament_id);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON public.match_events(match_id);
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 10. TABLA: players (Jugadores de cada equipo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  number INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_tournament ON public.players(tournament_id);
CREATE INDEX IF NOT EXISTS idx_players_team ON public.players(team_id);
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 11. PERMISOS PARA ROLES DE SUPABASE
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

