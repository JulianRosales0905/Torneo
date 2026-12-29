import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Database,
  Layers,
  LayoutDashboard,
  MapPin,
  Moon,
  MoreHorizontal,
  Radio,
  RefreshCw,
  Settings,
  Sun,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from './api/client';
import { CourtsView } from './components/CourtsView';
import { DashboardView } from './components/DashboardView';
import { GroupsView } from './components/GroupsView';
import { LiveScoringView } from './components/LiveScoringView';
import { MatchesView } from './components/MatchesView';
import { PaymentsView } from './components/PaymentsView';
import { StandingsView } from './components/StandingsView';
import { StatsView } from './components/StatsView';
import { TeamsView } from './components/TeamsView';
import { toast, Toaster } from './components/Toaster';
import { TournamentsView } from './components/TournamentsView';
import {
  Court,
  CourtBlackout,
  HealthResponse,
  Match,
  MatchEvent,
  PaymentsSummaryResponse,
  Player,
  StandingsResponse,
  Team,
  Tournament,
} from './types';

const TABS = [
  'dashboard',
  'live',
  'standings',
  'matches',
  'stats',
  'courts',
  'teams',
  'groups',
  'payments',
  'tournaments',
] as const;
type Tab = (typeof TABS)[number];

const MOBILE_TABS: Tab[] = ['dashboard', 'live', 'standings', 'matches'];
const SELECTED_KEY = 'torneopro-tournament';
const AUTO_REFRESH_MS = 30_000;

function tabFromHash(): Tab {
  const id = window.location.hash.slice(1) as Tab;
  return TABS.includes(id) ? id : 'dashboard';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('torneopro-theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  // La pestaña vive en la URL: sobrevive a recargas y funciona el botón Atrás
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [showMore, setShowMore] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(() =>
    localStorage.getItem(SELECTED_KEY)
  );
  const [courts, setCourts] = useState<Court[]>([]);
  const [blackouts, setBlackouts] = useState<CourtBlackout[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [allMatches, setAllMatches] = useState<Match[]>([]);
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [standings, setStandings] = useState<StandingsResponse>({ overall: [], byGroup: {} });
  const [paymentsSummary, setPaymentsSummary] = useState<PaymentsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Descarta respuestas viejas: de otro torneo o pedidas antes de guardar un marcador
  const currentTournamentRef = useRef(selectedTournamentId);
  currentTournamentRef.current = selectedTournamentId;
  const matchVersionRef = useRef(0);

  const setTab = useCallback((next: Tab) => {
    window.location.hash = next;
    setTabState(next);
    setShowMore(false);
    window.scrollTo({ top: 0 });
  }, []);

  const loadBaseData = useCallback(async () => {
    const version = matchVersionRef.current;
    try {
      const [h, tList, cList, mAll, bList] = await Promise.all([
        api.health(),
        api.listTournaments(),
        api.listCourts(),
        api.listMatches(),
        api.listCourtBlackouts().catch(() => []),
      ]);
      setApiError(null);
      setHealth(h);
      setTournaments(tList);
      setCourts(cList);
      if (version === matchVersionRef.current) setAllMatches(mAll);
      setBlackouts(bList);

      setSelectedTournamentId((prev) => {
        if (prev && tList.some((t) => t.id === prev)) return prev;
        return tList[0]?.id || null;
      });
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el servidor backend (http://localhost:4000).'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTournamentDetails = useCallback(async (tournamentId: string) => {
    const version = matchVersionRef.current;
    try {
      const [tTeams, tMatches, tStandings, tPayments, tEvents, tPlayers] = await Promise.all([
        api.listTeams(tournamentId),
        api.listMatches(tournamentId),
        api.getStandings(tournamentId),
        api.getPaymentsSummary(tournamentId).catch(() => null),
        api.listEvents(tournamentId).catch(() => []),
        api.listPlayers(tournamentId).catch(() => []),
      ]);
      if (currentTournamentRef.current !== tournamentId) return;
      setTeams(tTeams);
      if (version === matchVersionRef.current) {
        setMatches(tMatches);
        setStandings(tStandings);
      }
      setEvents(tEvents);
      setPlayers(tPlayers);
      setPaymentsSummary(tPayments);
    } catch (err) {
      console.error('Error cargando detalles del torneo:', err);
      setApiError(err instanceof Error ? err.message : 'No se pudo cargar el torneo');
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('torneopro-theme', theme);
  }, [theme]);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    // Evita mostrar datos del torneo anterior mientras carga el nuevo
    setTeams([]);
    setMatches([]);
    setEvents([]);
    setPlayers([]);
    setPaymentsSummary(null);
    setStandings({ overall: [], byGroup: {} });
    if (selectedTournamentId) {
      localStorage.setItem(SELECTED_KEY, selectedTournamentId);
      loadTournamentDetails(selectedTournamentId);
    }
  }, [selectedTournamentId, loadTournamentDetails]);

  useEffect(() => {
    const onHashChange = () => {
      setTabState(tabFromHash());
      setShowMore(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadBaseData(),
      selectedTournamentId ? loadTournamentDetails(selectedTournamentId) : undefined,
    ]);
  }, [loadBaseData, loadTournamentDetails, selectedTournamentId]);

  // Mantiene el marcador al día cuando otra persona carga resultados desde otro equipo
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };
    const timer = setInterval(refreshIfVisible, AUTO_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [refreshAll]);

  /** Refleja al instante un partido guardado y recalcula la tabla en segundo plano. */
  const handleMatchUpdated = (updated: Match) => {
    matchVersionRef.current += 1;
    const replace = (list: Match[]) => list.map((m) => (m.id === updated.id ? updated : m));
    setMatches(replace);
    setAllMatches(replace);
    if (selectedTournamentId) loadTournamentDetails(selectedTournamentId);
  };

  const selectedTournament = tournaments.find((t) => t.id === selectedTournamentId) || null;

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Resumen', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'live', label: 'Marcador', icon: <Radio className="w-4 h-4" /> },
    { id: 'standings', label: 'Tabla y Llaves', icon: <Trophy className="w-4 h-4" /> },
    { id: 'matches', label: 'Partidos y Cruces', icon: <Calendar className="w-4 h-4" /> },
    { id: 'stats', label: 'Estadísticas', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'courts', label: 'Canchas', icon: <MapPin className="w-4 h-4" /> },
    { id: 'teams', label: 'Equipos', icon: <Users className="w-4 h-4" /> },
    ...(selectedTournament?.format === 'groups_playoffs'
      ? [{ id: 'groups' as Tab, label: 'Grupos', icon: <Layers className="w-4 h-4" /> }]
      : []),
    { id: 'payments', label: 'Pagos', icon: <Wallet className="w-4 h-4" /> },
    { id: 'tournaments', label: 'Torneos', icon: <Settings className="w-4 h-4" /> },
  ];

  const eventsEnabled = Boolean(health?.matchEvents);
  const moreItems = navItems.filter((item) => !MOBILE_TABS.includes(item.id));
  const mobileLabels: Partial<Record<Tab, string>> = {
    standings: 'Tabla',
    matches: 'Partidos',
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-0 sm:min-h-16 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-600/25 shrink-0">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl leading-none tracking-wider text-white">
                TORNEOPRO
              </h1>
              <p className="text-[11px] font-medium text-slate-400 hidden sm:block">
                Canchas · Cruces · Tabla de Posiciones
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {tournaments.length > 0 && (
              <select
                value={selectedTournamentId || ''}
                onChange={(e) => setSelectedTournamentId(e.target.value)}
                aria-label="Seleccionar torneo"
                className="hidden sm:block bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white max-w-[220px] md:max-w-xs truncate"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            {health && (
              <span
                title={
                  health.storage === 'supabase'
                    ? 'Conectado a Supabase PostgreSQL'
                    : 'Modo Demo Local (configura backend/.env para usar Supabase)'
                }
                className={`hidden lg:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
                  health.storage === 'supabase'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                {health.storage === 'supabase' ? 'Supabase DB' : 'Demo Local'}
              </span>
            )}

            <button
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-sky-400" />
                  <span className="hidden sm:inline">Oscuro</span>
                </>
              )}
            </button>

            <button
              onClick={() => refreshAll().then(() => toast('Datos actualizados'))}
              title="Recargar datos"
              aria-label="Recargar datos"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile-only full-width tournament switcher */}
          {tournaments.length > 0 && (
            <div className="w-full sm:hidden">
              <select
                value={selectedTournamentId || ''}
                onChange={(e) => setSelectedTournamentId(e.target.value)}
                aria-label="Seleccionar torneo"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white truncate"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Navigation Tabs (en móvil se usa la barra inferior) */}
        <nav
          aria-label="Secciones"
          className="max-w-7xl mx-auto px-3 sm:px-6 hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar pb-2"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4 pb-24 sm:py-6">
        {apiError && (
          <div className="mb-6 bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl p-4 text-sm">
            <strong>Error de conexión:</strong> {apiError}. Asegúrate de que el backend esté corriendo en el puerto 4000.
          </div>
        )}

        {loading ? (
          <div role="status" aria-label="Cargando TorneoPro" className="space-y-6 animate-pulse">
            <div className="h-48 rounded-2xl bg-slate-900" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-slate-900" />
              ))}
            </div>
            <div className="h-64 rounded-2xl bg-slate-900" />
          </div>
        ) : tab === 'courts' ? (
          <CourtsView
            courts={courts}
            blackouts={blackouts}
            matches={allMatches}
            onRefresh={refreshAll}
          />
        ) : tab === 'tournaments' ? (
          <TournamentsView
            tournaments={tournaments}
            selectedTournamentId={selectedTournamentId}
            onSelect={(id) => {
              setSelectedTournamentId(id);
              setTab('dashboard');
            }}
            onRefresh={refreshAll}
          />
        ) : !selectedTournament ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center max-w-lg mx-auto mt-8 space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto">
              <Trophy className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-white">Aún no tienes torneos creados</h2>
            <p className="text-sm text-slate-400">
              Para gestionar equipos, cruces, tabla de posiciones o pagos, primero crea tu primer torneo.
              (También puedes ir a la pestaña <strong>Canchas</strong> para registrar tus canchas).
            </p>
            <button
              onClick={() => setTab('tournaments')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
            >
              Ir a crear mi primer torneo
            </button>
          </div>
        ) : tab === 'teams' ? (
          <TeamsView
            key={selectedTournament.id}
            tournament={selectedTournament}
            teams={teams}
            matches={matches}
            courts={courts}
            players={players}
            playersEnabled={Boolean(health?.players)}
            onRefresh={refreshAll}
          />
        ) : tab === 'stats' ? (
          <StatsView
            tournament={selectedTournament}
            matches={matches}
            teams={teams}
            events={events}
            eventsEnabled={eventsEnabled}
          />
        ) : tab === 'groups' && selectedTournament.format === 'groups_playoffs' ? (
          <GroupsView
            tournament={selectedTournament}
            teams={teams}
            matches={matches}
            courts={courts}
            onRefresh={refreshAll}
          />
        ) : tab === 'payments' ? (
          <PaymentsView
            key={selectedTournament.id}
            tournament={selectedTournament}
            summary={paymentsSummary}
            onRefresh={refreshAll}
          />
        ) : tab === 'live' ? (
          <LiveScoringView
            key={selectedTournament.id}
            tournament={selectedTournament}
            matches={matches}
            teams={teams}
            courts={courts}
            events={events}
            players={players}
            eventsEnabled={eventsEnabled}
            playersEnabled={Boolean(health?.players)}
            onGoToTeams={() => setTab('teams')}
            onMatchUpdated={handleMatchUpdated}
            onRefresh={refreshAll}
          />
        ) : tab === 'matches' ? (
          <MatchesView
            key={selectedTournament.id}
            tournament={selectedTournament}
            matches={matches}
            teams={teams}
            courts={courts}
            events={events}
            players={players}
            eventsEnabled={eventsEnabled}
            onRefresh={refreshAll}
          />
        ) : tab === 'standings' ? (
          <StandingsView
            tournament={selectedTournament}
            standings={standings}
            matches={matches}
            teams={teams}
            courts={courts}
            onRefresh={refreshAll}
          />
        ) : (
          <DashboardView
            tournament={selectedTournament}
            teams={teams}
            courts={courts}
            matches={matches}
            standings={standings}
            onNavigate={(target) => setTab(target)}
          />
        )}
      </main>

      {/* Barra inferior (solo móvil) */}
      {showMore && (
        <button
          aria-label="Cerrar menú"
          onClick={() => setShowMore(false)}
          className="sm:hidden fixed inset-0 z-30 bg-black/60 cursor-pointer"
        />
      )}
      <nav
        aria-label="Navegación principal"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900 border-t border-slate-800 pb-[env(safe-area-inset-bottom)]"
      >
        {showMore && (
          <div className="toast-in grid grid-cols-3 gap-2 p-3 border-b border-slate-800">
            {moreItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center gap-1.5 py-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  tab === item.id ? 'bg-emerald-600 text-white' : 'bg-slate-950 text-slate-300'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-5">
          {navItems
            .filter((item) => MOBILE_TABS.includes(item.id))
            .map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                aria-current={tab === item.id ? 'page' : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold cursor-pointer ${
                  tab === item.id ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {item.icon}
                {mobileLabels[item.id] || item.label}
              </button>
            ))}
          <button
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold cursor-pointer ${
              showMore || moreItems.some((i) => i.id === tab) ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <MoreHorizontal className="w-4 h-4" />
            Más
          </button>
        </div>
      </nav>

      <Toaster />
    </div>
  );
}
