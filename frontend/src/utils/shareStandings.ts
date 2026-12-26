import { toast } from '../components/Toaster';
import { StandingRow, StandingsResponse, Tournament } from '../types';

function sections(standings: StandingsResponse): [string, StandingRow[]][] {
  const groups = Object.entries(standings.byGroup);
  return groups.length > 0 ? groups : [['', standings.overall]];
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Abre el menú de compartir del dispositivo (WhatsApp, etc.) o copia la tabla como texto. */
export async function shareStandings(tournament: Tournament, standings: StandingsResponse) {
  const text = [
    `*${tournament.name}*`,
    'Tabla de posiciones',
    ...sections(standings).map(([name, rows]) =>
      [
        '',
        ...(name ? [`*${name}*`] : []),
        ...rows.map(
          (r) =>
            `${r.position}. ${r.team_name}: ${r.points} pts (PJ ${r.played}, DG ${signed(r.goal_difference)})`
        ),
      ].join('\n')
    ),
  ].join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: tournament.name, text });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Tabla copiada. Pégala en WhatsApp o donde quieras.');
  } catch {
    toast('El navegador no permitió copiar la tabla.', 'error');
  }
}

export function downloadStandingsCsv(tournament: Tournament, standings: StandingsResponse) {
  const header = ['Grupo', 'Pos', 'Equipo', 'PJ', 'PG', 'PE', 'PP', 'GF', 'GC', 'DG', 'PTS'];
  const rows = sections(standings).flatMap(([name, list]) =>
    list.map((r) => [
      name,
      r.position,
      r.team_name,
      r.played,
      r.won,
      r.drawn,
      r.lost,
      r.goals_for,
      r.goals_against,
      r.goal_difference,
      r.points,
    ])
  );
  // Punto y coma + BOM: Excel en español abre las columnas y las tildes correctamente
  const csv = [header, ...rows]
    .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `tabla-${tournament.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
