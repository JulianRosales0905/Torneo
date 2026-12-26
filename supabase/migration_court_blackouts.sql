-- ============================================================================
-- Migración: Horarios No Disponibles / Bloqueos de Canchas
-- Ejecuta este archivo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.court_blackouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  court_id UUID REFERENCES public.courts(id) ON DELETE CASCADE, -- NULL = aplica a TODAS las canchas
  day_of_week INTEGER CHECK (day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)), -- 0=Dom..6=Sáb, NULL=Todos los días
  specific_date DATE, -- Opcional: fecha exacta (si se llena, aplica solo a ese día)
  start_time TEXT NOT NULL, -- Formato 'HH:MM' (ej: '14:00')
  end_time TEXT NOT NULL,   -- Formato 'HH:MM' (ej: '16:00')
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_court_blackouts_court ON public.court_blackouts(court_id);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.court_blackouts TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

NOTIFY pgrst, 'reload schema';
