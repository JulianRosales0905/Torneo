-- ============================================================================
-- Migración: Configuración de Grupos y Playoffs (partido único) en Torneos
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS num_groups INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS teams_per_group INTEGER NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS playoff_single_leg BOOLEAN NOT NULL DEFAULT TRUE;
