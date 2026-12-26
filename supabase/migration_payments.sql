-- ============================================================================
-- Migración: Control de Inscripciones y Pagos / Abonos por Equipo
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Costo de inscripción por defecto en cada torneo
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS registration_fee NUMERIC(10, 2) NOT NULL DEFAULT 0;

-- 2. Costo de inscripción opcional por equipo (si es NULL, usa el del torneo)
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS registration_fee NUMERIC(10, 2);

-- 3. Tabla de pagos / abonos de equipos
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

-- 4. Permisos para roles de Supabase
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.team_payments TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
