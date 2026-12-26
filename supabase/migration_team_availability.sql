-- ============================================================================
-- Migración: Disponibilidad Horaria y Excepciones por Día en Equipos
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS time_preference TEXT NOT NULL DEFAULT 'any'
  CHECK (time_preference IN ('any', 'afternoon', 'night')),
  ADD COLUMN IF NOT EXISTS time_limit TEXT,
  ADD COLUMN IF NOT EXISTS schedule_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
