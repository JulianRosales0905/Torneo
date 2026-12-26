import type { jsPDF } from 'jspdf';
import { Court, Match, Player, Team, Tournament } from '../types';
import { formatDateTime, STAGE_LABELS } from './formatters';

export interface PlanillaPage {
  /** Sin equipo = el nombre también se escribe a mano */
  team?: Team;
  /** Sin partido = planilla con los datos del encuentro en blanco */
  match?: Match;
  rival?: Team | null;
  court?: Court | null;
}

export type PlanillaKind = 'match' | 'roster';

const LEFT = 12;
const RIGHT = 198;
const WIDTH = RIGHT - LEFT;
const MIN_ROWS = 20;

interface Column {
  label: string;
  width: number;
}

const MATCH_COLUMNS: Column[] = [
  { label: '', width: 8 },
  { label: 'N°', width: 13 },
  { label: 'Jugador', width: 77 },
  ...[1, 2, 3, 4, 5].map((n) => ({ label: String(n), width: 8 })),
  { label: 'Total', width: 14 },
  { label: '1a', width: 11 },
  { label: '2a', width: 11 },
  { label: 'Roja', width: 12 },
];

const ROSTER_COLUMNS: Column[] = [
  { label: '', width: 8 },
  { label: 'N°', width: 14 },
  { label: 'Nombre y apellido', width: 78 },
  { label: 'Documento', width: 38 },
  { label: 'Firma', width: 48 },
];

/** Escribe texto en una línea, reduciendo la letra si no cabe en `maxWidth`. */
function fitText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  align: 'left' | 'center' = 'left'
) {
  doc.setFontSize(size);
  const width = doc.getTextWidth(text);
  if (width > maxWidth) doc.setFontSize((size * maxWidth) / width);
  doc.text(text, x, y, { align });
}

function drawField(doc: jsPDF, label: string, value: string, x: number, y: number, width: number) {
  doc.setFont('helvetica', 'normal').setTextColor(90).setFontSize(8);
  doc.text(label, x, y);
  doc.setFont('helvetica', 'bold').setTextColor(0);
  if (value) fitText(doc, value, x, y + 5.5, width - 3, 11);
  doc.setDrawColor(150).setLineWidth(0.2).line(x, y + 7, x + width - 3, y + 7);
}

function stageLabel(m: Match): string {
  if (m.stage === 'group') return `${m.group_name || 'Grupos'}, fecha ${m.round_number}`;
  if (m.stage === 'league') return `Fecha ${m.round_number}`;
  return STAGE_LABELS[m.stage];
}

function drawPage(
  doc: jsPDF,
  kind: PlanillaKind,
  tournament: Tournament,
  page: PlanillaPage,
  roster: Player[]
) {
  const { team, match, rival, court } = page;

  // Encabezado
  doc.setFont('helvetica', 'normal').setTextColor(0);
  fitText(doc, tournament.name, LEFT, 15, 120, 11);
  doc.setFont('helvetica', 'bold').setFontSize(11);
  doc.text(kind === 'match' ? 'PLANILLA DE PARTIDO' : 'PLANILLA DE INSCRIPCIÓN', RIGHT, 15, {
    align: 'right',
  });
  doc.setDrawColor(0).setLineWidth(0.6).line(LEFT, 18, RIGHT, 18);
  if (team) {
    doc.setFillColor(team.color).rect(LEFT, 22, 4, 9, 'F');
    fitText(doc, team.name, LEFT + 7, 29.5, WIDTH - 9, 20);
  } else {
    drawField(doc, 'Equipo', '', LEFT, 24, WIDTH + 3);
  }

  let top: number;
  if (kind === 'match') {
    drawField(doc, 'Rival', rival?.name || '', LEFT, 37, 93);
    drawField(doc, 'Fecha y hora', match?.scheduled_at ? formatDateTime(match.scheduled_at) : '', LEFT + 93, 37, 93);
    drawField(doc, 'Cancha', court?.name || '', LEFT, 49, 62);
    drawField(doc, 'Fase', match ? stageLabel(match) : '', LEFT + 62, 49, 62);
    drawField(doc, 'Árbitro', '', LEFT + 124, 49, 62);
    top = 61;
  } else {
    drawField(doc, 'Grupo', team?.group_name || '', LEFT, 37, 46);
    drawField(doc, 'Delegado', '', LEFT + 46, 37, 80);
    drawField(doc, 'Teléfono', '', LEFT + 126, 37, 60);
    top = 49;
  }

  // Tabla de jugadores
  const columns = kind === 'match' ? MATCH_COLUMNS : ROSTER_COLUMNS;
  const xs = columns.reduce<number[]>((acc, c) => [...acc, acc[acc.length - 1] + c.width], [LEFT]);
  const rows = Math.max(MIN_ROWS, roster.length);
  const bodyTop = top + 11;
  const bodyBottom = kind === 'match' ? 236 : 262;
  const rowHeight = Math.min(8.6, (bodyBottom - bodyTop) / rows);
  const tableBottom = bodyTop + rowHeight * rows;

  doc.setFillColor('#e8e8e8').rect(LEFT, top, WIDTH, 11, 'F');
  doc.setTextColor(0).setFont('helvetica', 'bold').setFontSize(8.5);
  if (kind === 'match') {
    doc.text('Goles (marque uno por gol)', (xs[3] + xs[9]) / 2, top + 4, { align: 'center' });
    doc.text('Amarillas', (xs[9] + xs[11]) / 2, top + 4, { align: 'center' });
  }
  columns.forEach((c, i) => {
    const isName = i === 2;
    doc.text(c.label, isName ? xs[i] + 2 : (xs[i] + xs[i + 1]) / 2, top + 9, {
      align: isName ? 'left' : 'center',
    });
  });

  doc.setDrawColor(90).setLineWidth(0.2);
  for (let r = 0; r <= rows; r++) {
    doc.line(LEFT, bodyTop + r * rowHeight, RIGHT, bodyTop + r * rowHeight);
  }
  doc.line(LEFT, top, RIGHT, top);
  xs.forEach((x, i) => {
    // Las casillas agrupadas empiezan debajo de su título
    const grouped = kind === 'match' && ((i > 3 && i < 9) || i === 10);
    doc.line(x, grouped ? top + 5.5 : top, x, tableBottom);
  });

  for (let r = 0; r < rows; r++) {
    const y = bodyTop + r * rowHeight + rowHeight / 2 + 1.4;
    doc.setFont('helvetica', 'normal').setTextColor(120).setFontSize(7.5);
    doc.text(String(r + 1), (xs[0] + xs[1]) / 2, y, { align: 'center' });
    const player = roster[r];
    if (!player) continue;
    doc.setTextColor(0);
    if (player.number !== null) {
      doc.setFont('helvetica', 'bold').setFontSize(10);
      doc.text(String(player.number), (xs[1] + xs[2]) / 2, y, { align: 'center' });
    }
    doc.setFont('helvetica', 'normal');
    fitText(doc, player.name, xs[2] + 2, y, columns[2].width - 4, 10);
  }

  // Resultado y firmas
  if (kind === 'match') {
    const boxTop = tableBottom + 5;
    const box = (x: number, w: number, label: string) => {
      doc.setDrawColor(90).setLineWidth(0.2).rect(x, boxTop, w, 15);
      doc.setFont('helvetica', 'normal').setTextColor(90);
      fitText(doc, label, x + w / 2, boxTop + 3.5, w - 2, 7.5, 'center');
    };
    box(LEFT, 34, team ? `Goles ${team.short_name || team.name}` : 'Goles equipo');
    box(LEFT + 34, 34, rival ? `Goles ${rival.short_name || rival.name}` : 'Goles rival');
    box(LEFT + 68, 24, 'Penales (si hubo)');
    box(LEFT + 92, WIDTH - 92, 'Autogoles y observaciones');
    doc.setTextColor(0);
  }

  const signatures =
    kind === 'match'
      ? ['Capitán o delegado', 'Árbitro', 'Mesa de control']
      : ['Delegado', 'Organización'];
  const slot = WIDTH / signatures.length;
  doc.setFont('helvetica', 'normal').setTextColor(60).setFontSize(8.5);
  signatures.forEach((label, i) => {
    const x = LEFT + slot * i;
    doc.setDrawColor(0).line(x + 6, 280, x + slot - 6, 280);
    doc.text(label, x + slot / 2, 284.5, { align: 'center' });
  });
}

export function sortRoster(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) => (a.number ?? 9999) - (b.number ?? 9999) || a.name.localeCompare(b.name)
  );
}

/** Una hoja A4 por cada equipo (y partido). La librería de PDF se descarga solo al usarla. */
export async function buildPlanillasPdf(
  kind: PlanillaKind,
  tournament: Tournament,
  pages: PlanillaPage[],
  players: Player[]
): Promise<jsPDF> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  pages.forEach((page, i) => {
    if (i > 0) doc.addPage();
    const roster = sortRoster(players.filter((p) => p.team_id === page.team?.id));
    drawPage(doc, kind, tournament, page, roster);
  });
  return doc;
}
