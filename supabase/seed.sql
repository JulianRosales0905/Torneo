-- ============================================================================
-- Datos de ejemplo opcionales para Supabase (ejecutar después de schema.sql)
-- ============================================================================

INSERT INTO public.courts (id, name, location, surface, is_active) VALUES
  ('11111111-1111-1111-1111-111111111101', 'Cancha 1 - Principal', 'Complejo Norte', 'Césped sintético F7', true),
  ('11111111-1111-1111-1111-111111111102', 'Cancha 2 - Techada', 'Complejo Norte', 'Piso Futsal', true),
  ('11111111-1111-1111-1111-111111111103', 'Cancha 3 - Sur', 'Complejo Sur', 'Césped sintético F5', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tournaments (id, name, sport, format, points_win, points_draw, points_loss, match_duration_minutes, status, start_date) VALUES
  ('22222222-2222-2222-2222-222222222201', 'Copa Verano Futsal 2026', 'futbol', 'league', 3, 1, 0, 60, 'active', CURRENT_DATE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.teams (id, tournament_id, name, short_name, group_name, color) VALUES
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201', 'Atlético Central', 'ATC', NULL, '#10b981'),
  ('33333333-3333-3333-3333-333333333302', '22222222-2222-2222-2222-222222222201', 'Deportivo Rayo', 'RAY', NULL, '#3b82f6'),
  ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222201', 'Real Barrio', 'RBA', NULL, '#f59e0b'),
  ('33333333-3333-3333-3333-333333333304', '22222222-2222-2222-2222-222222222201', 'Unión del Sur', 'UDS', NULL, '#ef4444')
ON CONFLICT (id) DO NOTHING;
