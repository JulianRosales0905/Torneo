-- ============================================================================
-- Migración: Jugadores por equipo, goleadores, tarjetas y definición por penales
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- Solo agrega columnas y tablas nuevas: no modifica ni borra datos existentes.
-- Se puede ejecutar más de una vez sin problema.
-- ============================================================================

-- 1. Penales en llaves eliminatorias (NULL = no hubo definición por penales)
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS home_penalties INTEGER,
  ADD COLUMN IF NOT EXISTS away_penalties INTEGER;

-- 2. Eventos del partido: goles, autogoles y tarjetas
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

-- 3. Seguridad: solo el backend (service_role) accede a la tabla
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.match_events TO service_role;

-- 4. Jugadores de cada equipo (plantel)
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
GRANT ALL ON TABLE public.players TO service_role;

-- 5. Refrescar la API de Supabase para que reconozca los cambios
NOTIFY pgrst, 'reload schema';
