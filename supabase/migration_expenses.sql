-- ============================================================================
-- Migración: Gastos del campeonato (Árbitros, copias, premios, etc.)
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- Solo agrega la tabla nueva: no modifica ni borra datos existentes.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tournament_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Otros',
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'Efectivo',
  spent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tournament_expenses_tournament
  ON public.tournament_expenses(tournament_id);

ALTER TABLE public.tournament_expenses ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.tournament_expenses TO service_role;

NOTIFY pgrst, 'reload schema';
