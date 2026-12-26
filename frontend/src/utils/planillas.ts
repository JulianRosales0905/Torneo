import type { jsPDF } from 'jspdf';
import logoLeftUrl from '../assets/logo-left.png';
import logoRightUrl from '../assets/logo-right.png';
import { Court, Match, Player, Team, Tournament } from '../types';
import { formatHour12h, STAGE_LABELS } from './formatters';

interface LoadedLogos {
  left: string | null;
  right: string | null;
}

let cachedLogos: LoadedLogos | null = null;

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function getOfficialLogos(): Promise<LoadedLogos> {
  if (cachedLogos) return cachedLogos;
  const [left, right] = await Promise.all([
    fetchAsDataUrl(logoLeftUrl),
    fetchAsDataUrl(logoRightUrl),
  ]);
  cachedLogos = { left, right };
  return cachedLogos;
}

export interface PlanillaPage {
  /** Para Planilla de Inscripción (roster): equipo a inscribir */
  team?: Team;
  /** Para Planilla de Juego (match): equipo local y visitante en la misma hoja */
  homeTeam?: Team | null;
  awayTeam?: Team | null;
  /** Sin partido = planilla con los datos del encuentro en blanco */
  match?: Match;
  matchNumber?: number;
  rival?: Team | null;
  court?: Court | null;
}

export type PlanillaKind = 'match' | 'roster';

// Paleta oficial de las plantillas (Sintética Panamericana)
const NAVY: [number, number, number] = [18, 43, 74];       // #122B4A
const BLUE: [number, number, number] = [44, 102, 146];     // #2C6692
const GREEN: [number, number, number] = [42, 122, 82];     // #2A7A52
const GOLD: [number, number, number] = [196, 158, 72];     // #C49E48
const LIGHT_BG: [number, number, number] = [238, 243, 248];// #EEF3F8
const BORDER: [number, number, number] = [75, 95, 118];    // #4B5F76
const DARK_TEXT: [number, number, number] = [15, 23, 42];  // #0F172A

const PAGE_W = 210;
const PAGE_H = 297;
const LEFT = 10;
const RIGHT = 200;
const WIDTH = RIGHT - LEFT; // 190mm

function fitText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  align: 'left' | 'center' | 'right' = 'left'
) {
  doc.setFontSize(size);
  const w = doc.getTextWidth(text);
  if (w > maxWidth && w > 0) {
    doc.setFontSize(Math.max(5.5, (size * maxWidth) / w));
  }
  doc.text(text, x, y, { align });
}

function stageLabel(m: Match): string {
  if (m.stage === 'group') return `${m.group_name || 'Grupos'} - F${m.round_number}`;
  if (m.stage === 'league') return `Fecha ${m.round_number}`;
  return STAGE_LABELS[m.stage] || m.stage;
}

function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return formatHour12h(d.getHours(), d.getMinutes());
}

/** Dibuja un escudo deportivo vectorial limpio para el encabezado izquierdo/derecho */
function drawEmblem(doc: jsPDF, cx: number, cy: number, variant: 'left' | 'right') {
  // Estrellas doradas arriba
  doc.setFillColor(...GOLD);
  doc.circle(cx, cy - 13.5, 1.0, 'F');
  doc.circle(cx - 3.6, cy - 12.6, 0.8, 'F');
  doc.circle(cx + 3.6, cy - 12.6, 0.8, 'F');

  // Escudo principal (polígono suave usando rect + triángulo)
  doc.setFillColor(...NAVY);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.7);
  doc.roundedRect(cx - 10, cy - 10.5, 20, 14, 2.5, 2.5, 'FD');
  doc.triangle(cx - 9.8, cy + 2.5, cx + 9.8, cy + 2.5, cx, cy + 12.5, 'F');
  doc.setDrawColor(...GOLD);
  doc.line(cx - 9.8, cy + 2.5, cx, cy + 12.5);
  doc.line(cx + 9.8, cy + 2.5, cx, cy + 12.5);

  if (variant === 'left') {
    // Franja verde inferior + balón arriba + texto SINTÉTICA
    doc.setFillColor(255, 255, 255);
    doc.circle(cx, cy - 5.2, 4.1, 'F');
    doc.setFillColor(...NAVY);
    doc.circle(cx, cy - 5.2, 1.5, 'F');

    doc.setFillColor(...NAVY);
    doc.roundedRect(cx - 12.5, cy - 0.5, 25, 6, 1.2, 1.2, 'F');
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.35);
    doc.roundedRect(cx - 12.5, cy - 0.5, 25, 6, 1.2, 1.2, 'S');

    doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(5.5);
    doc.text('SINTÉTICA', cx, cy + 2.7, { align: 'center' });
    doc.setFillColor(...GREEN);
    doc.roundedRect(cx - 9.5, cy + 4.4, 19, 3, 0.8, 0.8, 'F');
    doc.setFontSize(3.9);
    doc.text('PANAMERICANA', cx, cy + 6.4, { align: 'center' });
  } else {
    // Escudo con aro verde/blanco y balón central
    doc.setFillColor(...GREEN);
    doc.circle(cx, cy - 0.5, 7.2, 'F');
    doc.setFillColor(255, 255, 255);
    doc.circle(cx, cy - 0.5, 5.4, 'F');
    doc.setFillColor(...NAVY);
    doc.circle(cx, cy - 0.5, 2.2, 'F');
    // Hojas de laurel laterales estilizadas
    doc.setDrawColor(...GREEN);
    doc.setLineWidth(1.1);
    doc.line(cx - 12.5, cy - 6, cx - 12, cy + 5);
    doc.line(cx - 12, cy + 5, cx - 5, cy + 12);
    doc.line(cx + 12.5, cy - 6, cx + 12, cy + 5);
    doc.line(cx + 12, cy + 5, cx + 5, cy + 12);
  }
}

/** Encabezado común + cinta inclinada + pie de página oficial */
function drawOfficialChrome(
  doc: jsPDF,
  ribbonTitle: string,
  footerLabel: string,
  logos: LoadedLogos
) {
  // 1. Barra superior tricolor (Navy -> Blue -> Green) con línea dorada
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 108, 4.5, 'F');
  doc.setFillColor(...BLUE);
  doc.rect(108, 0, 54, 4.5, 'F');
  doc.setFillColor(...GREEN);
  doc.rect(162, 0, 48, 4.5, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(106, 4.5, 104, 1.0, 'F');

  // 2. Logos oficiales originales (con fallback vectorial si falla la carga)
  if (logos.left) {
    doc.addImage(logos.left, 'PNG', 10, 7.5, 31, 32);
  } else {
    drawEmblem(doc, 26, 23, 'left');
  }
  if (logos.right) {
    doc.addImage(logos.right, 'PNG', 169, 7.5, 30, 31);
  } else {
    drawEmblem(doc, 184, 23, 'right');
  }

  // 3. Título central oficial
  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(15.5);
  doc.text('1er CAMPEONATO DE', PAGE_W / 2, 18.5, { align: 'center' });
  doc.setFontSize(16.5);
  doc.text('SINTÉTICA PANAMERICANA', PAGE_W / 2, 26, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(45, 55, 72);
  doc.text('Pasto - Nariño', PAGE_W / 2, 32.5, { align: 'center' });

  // 4. Cinta inclinada azul marino con franjas doradas laterales
  const rY = 39.5;
  const rH = 9.5;
  const rW = 86;
  const rX = (PAGE_W - rW) / 2;

  // Líneas doradas horizontales a los lados
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.5);
  doc.line(LEFT, rY + rH / 2, rX - 5, rY + rH / 2);
  doc.line(rX + rW + 5, rY + rH / 2, RIGHT, rY + rH / 2);

  // Franjas doradas inclinadas (paralelogramos)
  doc.setFillColor(...GOLD);
  doc.triangle(rX - 4, rY + rH, rX - 1.5, rY, rX + 0.5, rY, 'F');
  doc.triangle(rX - 4, rY + rH, rX - 2, rY + rH, rX + 0.5, rY, 'F');
  doc.triangle(rX + rW - 0.5, rY + rH, rX + rW + 2, rY, rX + rW + 4, rY, 'F');
  doc.triangle(rX + rW - 0.5, rY + rH, rX + rW + 1.5, rY + rH, rX + rW + 4, rY, 'F');

  // Cuerpo de la cinta azul marino
  doc.setFillColor(...NAVY);
  doc.rect(rX + 1.5, rY, rW - 3, rH, 'F');
  doc.triangle(rX - 1, rY + rH, rX + 1.5, rY, rX + 1.5, rY + rH, 'F');
  doc.triangle(rX + rW - 1.5, rY, rX + rW + 1, rY, rX + rW - 1.5, rY + rH, 'F');

  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(13.5);
  doc.text(ribbonTitle, PAGE_W / 2, rY + 6.7, { align: 'center' });

  // 5. Pie de página oficial azul marino con franja dorada
  doc.setFillColor(...GOLD);
  doc.rect(0, PAGE_H - 9.8, PAGE_W, 1.0, 'F');
  doc.setFillColor(...NAVY);
  doc.rect(0, PAGE_H - 8.8, PAGE_W, 8.8, 'F');
  doc.setFont('helvetica', 'normal').setTextColor(255, 255, 255).setFontSize(7.5);
  doc.text(
    `1er CAMPEONATO DE SINTÉTICA PANAMERICANA  •  PASTO, NARIÑO  •  ${footerLabel}`,
    PAGE_W / 2,
    PAGE_H - 3.4,
    { align: 'center' }
  );
}

/** Dibuja la tabla lateral (Local o Visitante) de la Planilla de Juego */
function drawMatchTeamTable(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  sideLabel: string,
  team: Team | null | undefined,
  roster: Player[]
) {
  const topGoldH = 1.6;
  const titleH = 8.5;
  const colHeaderH = 9.5;
  const numRows = 10;
  const rowH = 10.6;
  const footerH = 14.5;

  // Franja dorada superior
  doc.setFillColor(...GOLD);
  doc.rect(x, y, w, topGoldH, 'F');

  // Encabezado EQUIPO LOCAL / VISITANTE
  const tY = y + topGoldH;
  doc.setFillColor(...NAVY);
  doc.rect(x, tY, w, titleH, 'F');
  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(9);
  doc.text(`${sideLabel}:`, x + 2.5, tY + 5.8);

  const labelW = doc.getTextWidth(`${sideLabel}:`) + 4;
  if (team?.name) {
    fitText(doc, team.name.toUpperCase(), x + labelW + 1, tY + 5.8, w - labelW - 4, 9);
  }
  doc.setDrawColor(255, 255, 255).setLineWidth(0.3);
  doc.line(x + labelW, tY + 6.8, x + w - 2.5, tY + 6.8);

  // Franja dorada delgada entre título y columnas
  doc.setFillColor(...GOLD);
  doc.rect(x, tY + titleH, w, 0.9, 'F');

  // Columnas: N° | NOMBRE DEL JUGADOR | DOCUMENTO / CÉDULA | TA | TR | GOLES
  const cY = tY + titleH + 0.9;
  const cols = [
    { label: 'N°', w: 8 },
    { label: 'NOMBRE DEL JUGADOR', w: 37 },
    { label: 'DOCUMENTO\n/ CÉDULA', w: 22 },
    { label: 'TA', w: 7.5 },
    { label: 'TR', w: 7.5 },
    { label: 'GOLES', w: 11 },
  ]; // suma = 93mm

  doc.setFillColor(...BLUE);
  doc.rect(x, cY, w, colHeaderH, 'F');

  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(6.5);
  let cx = x;
  cols.forEach((c) => {
    const lines = c.label.split('\n');
    if (lines.length === 1) {
      doc.text(c.label, cx + c.w / 2, cY + 5.8, { align: 'center' });
    } else {
      doc.text(lines[0], cx + c.w / 2, cY + 4.1, { align: 'center' });
      doc.text(lines[1], cx + c.w / 2, cY + 7.4, { align: 'center' });
    }
    cx += c.w;
  });

  // Filas 1..10
  const bodyY = cY + colHeaderH;
  const bodyH = numRows * rowH;

  doc.setDrawColor(...BORDER).setLineWidth(0.28);
  doc.rect(x, cY, w, colHeaderH + bodyH, 'S');

  for (let r = 0; r < numRows; r++) {
    const ry = bodyY + r * rowH;
    if (r > 0) doc.line(x, ry, x + w, ry);

    // Número de fila (1..10)
    doc.setFont('helvetica', 'normal').setTextColor(...DARK_TEXT).setFontSize(8.5);
    doc.text(String(r + 1), x + cols[0].w / 2, ry + rowH / 2 + 1.5, { align: 'center' });

    const player = roster[r];
    if (player) {
      doc.setFont('helvetica', 'normal').setTextColor(...DARK_TEXT);
      const displayName =
        player.number !== null ? `#${player.number} ${player.name}` : player.name;
      fitText(doc, displayName, x + cols[0].w + 1.5, ry + rowH / 2 + 1.5, cols[1].w - 3, 7.8);
    }
  }

  // Líneas verticales de columnas
  let vx = x;
  for (let i = 0; i < cols.length - 1; i++) {
    vx += cols[i].w;
    doc.line(vx, cY, vx, bodyY + bodyH);
  }

  // Pie de tabla: MARCADOR FINAL [ ] | FIRMA CAPITÁN: _____
  const fY = bodyY + bodyH;
  doc.setFillColor(...LIGHT_BG);
  doc.rect(x, fY, w * 0.48, footerH, 'F');
  doc.setFillColor(255, 255, 255);
  doc.rect(x + w * 0.48, fY, w * 0.52, footerH, 'F');
  doc.setDrawColor(...BORDER).setLineWidth(0.3);
  doc.rect(x, fY, w, footerH, 'S');
  doc.line(x + w * 0.48, fY, x + w * 0.48, fY + footerH);

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(7.5);
  doc.text('MARCADOR FINAL:', x + 2.2, fY + 8.5);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...NAVY).setLineWidth(0.45);
  doc.rect(x + w * 0.48 - 12.5, fY + 3, 10, 8.5, 'FD');

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(7.2);
  doc.text('FIRMA CAPITÁN:', x + w * 0.48 + 2.5, fY + 5.2);
  doc.setDrawColor(...BORDER).setLineWidth(0.28);
  doc.line(x + w * 0.48 + 2.5, fY + 11.8, x + w - 2.5, fY + 11.8);
}

/** PLANILLA 1: PLANILLA DE JUEGO */
function drawMatchSheet(
  doc: jsPDF,
  tournament: Tournament,
  page: PlanillaPage,
  allPlayers: Player[],
  logos: LoadedLogos
) {
  drawOfficialChrome(doc, 'PLANILLA DE JUEGO', 'PLANILLA OFICIAL DE JUEGO', logos);

  const { match, court, matchNumber } = page;
  const homeTeam = page.homeTeam !== undefined ? page.homeTeam : page.team || null;
  const awayTeam = page.awayTeam !== undefined ? page.awayTeam : page.rival || null;

  // Cuadro de metadatos del partido
  const infoY = 55;
  const infoH = 19.5;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.roundedRect(LEFT, infoY, WIDTH, infoH, 2.5, 2.5, 'FD');

  const drawMetaField = (label: string, val: string, x: number, y: number, lineW: number) => {
    doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(8);
    doc.text(`${label}:`, x, y);
    const lw = doc.getTextWidth(`${label}:`) + 2;
    doc.setDrawColor(...BORDER).setLineWidth(0.25);
    doc.line(x + lw, y + 0.8, x + lineW, y + 0.8);
    if (val) {
      doc.setFont('helvetica', 'normal').setTextColor(...NAVY);
      fitText(doc, val, x + lw + 1, y - 0.3, lineW - lw - 2, 8.2);
    }
  };

  drawMetaField('FECHA', formatDateOnly(match?.scheduled_at), LEFT + 5, infoY + 7.2, 62);
  drawMetaField('HORA', formatTimeOnly(match?.scheduled_at), LEFT + 73, infoY + 7.2, 46);
  drawMetaField('CANCHA', court?.name || '', LEFT + 125, infoY + 7.2, 60);

  drawMetaField(
    'CATEGORÍA',
    match ? stageLabel(match) : tournament.sport.toUpperCase(),
    LEFT + 5,
    infoY + 15.2,
    62
  );
  drawMetaField(
    'PARTIDO N°',
    matchNumber ? String(matchNumber) : '',
    LEFT + 73,
    infoY + 15.2,
    46
  );
  drawMetaField('ÁRBITRO', '', LEFT + 125, infoY + 15.2, 60);

  // Dos tablas paralelas (Local y Visitante) — 93mm cada una + 4mm de separación = 190mm
  const tableY = 79.5;
  const halfW = 93;
  const homeRoster = homeTeam ? sortRoster(allPlayers.filter((p) => p.team_id === homeTeam.id)) : [];
  const awayRoster = awayTeam ? sortRoster(allPlayers.filter((p) => p.team_id === awayTeam.id)) : [];

  drawMatchTeamTable(doc, LEFT, tableY, halfW, 'EQUIPO LOCAL', homeTeam, homeRoster);
  drawMatchTeamTable(doc, LEFT + halfW + 4, tableY, halfW, 'EQUIPO VISITANTE', awayTeam, awayRoster);

  // Cuadro OBSERVACIONES / INCIDENCIAS DEL PARTIDO
  const obsY = 225.5;
  const obsH = 33;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.roundedRect(LEFT, obsY, WIDTH, obsH, 2.5, 2.5, 'FD');

  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(LEFT + 0.3, obsY + 0.3, WIDTH - 0.6, 7.5, 2.2, 2.2, 'F');
  doc.setDrawColor(...BORDER).setLineWidth(0.25);
  doc.line(LEFT, obsY + 8, RIGHT, obsY + 8);

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(8.2);
  doc.text('OBSERVACIONES / INCIDENCIAS DEL PARTIDO', LEFT + 3.5, obsY + 5.5);

  // Líneas punteadas para escribir observaciones
  doc.setDrawColor(180, 190, 205).setLineWidth(0.25);
  [obsY + 15, obsY + 22, obsY + 29].forEach((ly) => {
    doc.line(LEFT + 3.5, ly, RIGHT - 3.5, ly);
  });

  // Firmas inferiores
  const sigY = 274;
  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(8.5);
  doc.text('FIRMA DEL PLANILLERO:', LEFT + 2, sigY);
  doc.setDrawColor(...DARK_TEXT).setLineWidth(0.3);
  doc.line(LEFT + 41, sigY + 0.6, LEFT + 92, sigY + 0.6);

  doc.text('FIRMA DEL ÁRBITRO:', LEFT + 101, sigY);
  doc.line(LEFT + 136, sigY + 0.6, RIGHT - 2, sigY + 0.6);
}

/** PLANILLA 2: PLANILLA DE INSCRIPCIÓN */
function drawRosterSheet(
  doc: jsPDF,
  page: PlanillaPage,
  roster: Player[],
  logos: LoadedLogos
) {
  drawOfficialChrome(doc, 'PLANILLA DE INSCRIPCIÓN', 'PLANILLA OFICIAL DE INSCRIPCIÓN', logos);

  const { team } = page;

  // 1. Bloque INFORMACIÓN DEL EQUIPO
  const infoY = 56;
  doc.setFillColor(...GOLD);
  doc.rect(LEFT, infoY, WIDTH, 1.6, 'F');

  doc.setFillColor(...NAVY);
  doc.rect(LEFT, infoY + 1.6, WIDTH, 8.5, 'F');
  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(10);
  doc.text('INFORMACIÓN DEL EQUIPO', PAGE_W / 2, infoY + 7.4, { align: 'center' });

  const boxY = infoY + 10.1;
  const rowInfoH = 12;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.roundedRect(LEFT, boxY, WIDTH, rowInfoH * 2, 0, 0, 'FD');
  doc.line(LEFT, boxY + rowInfoH, RIGHT, boxY + rowInfoH);

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(9);
  doc.text('NOMBRE DEL EQUIPO:', LEFT + 3.5, boxY + 7.8);
  if (team?.name) {
    doc.setFont('helvetica', 'bold').setTextColor(...NAVY);
    fitText(doc, team.name.toUpperCase(), LEFT + 44, boxY + 7.8, WIDTH - 48, 11);
  }

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(9);
  doc.text('COLOR DEL UNIFORME:', LEFT + 3.5, boxY + rowInfoH + 7.8);
  if (team?.color) {
    doc.setFillColor(team.color);
    doc.setDrawColor(...BORDER).setLineWidth(0.25);
    doc.roundedRect(LEFT + 46, boxY + rowInfoH + 3.2, 8, 5.5, 1, 1, 'FD');
    doc.setFont('helvetica', 'normal').setTextColor(...DARK_TEXT).setFontSize(8.5);
    doc.text(team.color.toUpperCase(), LEFT + 56, boxY + rowInfoH + 7.4);
  }

  // 2. Tabla de Jugadores (8 filas)
  const pTableY = 95;
  const pCols = [
    { label: 'N°', w: 12 },
    { label: 'NOMBRES Y APELLIDOS', w: 74 },
    { label: 'EDAD', w: 18 },
    { label: 'NÚMERO DE DOCUMENTO', w: 48 },
    { label: 'TELÉFONO', w: 38 },
  ]; // suma = 190mm
  const pHeaderH = 9.5;
  const numPlayerRows = Math.max(8, roster.length);
  const pRowH = Math.min(12.2, 98 / numPlayerRows);

  doc.setFillColor(...BLUE);
  doc.rect(LEFT, pTableY, WIDTH, pHeaderH, 'F');
  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(8.5);
  let px = LEFT;
  pCols.forEach((c) => {
    doc.text(c.label, px + c.w / 2, pTableY + 6.2, { align: 'center' });
    px += c.w;
  });

  const pBodyY = pTableY + pHeaderH;
  const pBodyH = numPlayerRows * pRowH;
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.rect(LEFT, pTableY, WIDTH, pHeaderH + pBodyH, 'S');

  for (let r = 0; r < numPlayerRows; r++) {
    const ry = pBodyY + r * pRowH;
    if (r > 0) doc.line(LEFT, ry, RIGHT, ry);

    doc.setFont('helvetica', 'normal').setTextColor(...DARK_TEXT).setFontSize(9.5);
    doc.text(String(r + 1), LEFT + pCols[0].w / 2, ry + pRowH / 2 + 1.5, { align: 'center' });

    const player = roster[r];
    if (player) {
      const displayName =
        player.number !== null ? `#${player.number} ${player.name}` : player.name;
      fitText(doc, displayName, LEFT + pCols[0].w + 2.5, ry + pRowH / 2 + 1.5, pCols[1].w - 5, 9.5);
    }
  }

  let pvx = LEFT;
  for (let i = 0; i < pCols.length - 1; i++) {
    pvx += pCols[i].w;
    doc.line(pvx, pTableY, pvx, pBodyY + pBodyH);
  }

  // 3. Bloque INFORMACIÓN DE DELEGADOS (2 filas)
  const delY = pBodyY + pBodyH + 8;
  doc.setFillColor(...GOLD);
  doc.rect(LEFT, delY, WIDTH, 1.6, 'F');

  doc.setFillColor(...NAVY);
  doc.rect(LEFT, delY + 1.6, WIDTH, 8.5, 'F');
  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(10);
  doc.text('INFORMACIÓN DE DELEGADOS', PAGE_W / 2, delY + 7.4, { align: 'center' });

  const dCols = [
    { label: 'ORDEN', w: 18 },
    { label: 'NOMBRES Y APELLIDOS', w: 72 },
    { label: 'TELÉFONO', w: 40 },
    { label: 'CORREO ELECTRÓNICO', w: 60 },
  ]; // suma = 190mm
  const dHeadY = delY + 10.1;
  const dHeadH = 8.5;
  const dRowH = 11.5;

  doc.setFillColor(...BLUE);
  doc.rect(LEFT, dHeadY, WIDTH, dHeadH, 'F');
  doc.setFont('helvetica', 'bold').setTextColor(255, 255, 255).setFontSize(8.2);
  let dx = LEFT;
  dCols.forEach((c) => {
    doc.text(c.label, dx + c.w / 2, dHeadY + 5.6, { align: 'center' });
    dx += c.w;
  });

  const dBodyY = dHeadY + dHeadH;
  const dBodyH = dRowH * 2;
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.rect(LEFT, dHeadY, WIDTH, dHeadH + dBodyH, 'S');
  doc.line(LEFT, dBodyY + dRowH, RIGHT, dBodyY + dRowH);

  [1, 2].forEach((n, idx) => {
    const ry = dBodyY + idx * dRowH;
    doc.setFont('helvetica', 'normal').setTextColor(...DARK_TEXT).setFontSize(9.5);
    doc.text(String(n), LEFT + dCols[0].w / 2, ry + dRowH / 2 + 1.5, { align: 'center' });
  });

  let dvx = LEFT;
  for (let i = 0; i < dCols.length - 1; i++) {
    dvx += dCols[i].w;
    doc.line(dvx, dHeadY, dvx, dBodyY + dBodyH);
  }

  // 4. Cuadro NOTA oficial
  const noteY = Math.min(263, dBodyY + dBodyH + 8);
  const noteH = 16;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER).setLineWidth(0.32);
  doc.roundedRect(LEFT, noteY, WIDTH, noteH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold').setTextColor(...DARK_TEXT).setFontSize(8.5);
  doc.text('NOTA:', LEFT + 3.5, noteY + 6.5);
  doc.setFont('helvetica', 'normal').setTextColor(30, 41, 59).setFontSize(8.3);
  doc.text(
    'Los jugadores participantes deben presentarse con documento en mano a la hora de competir, ropa',
    LEFT + 15.5,
    noteY + 6.5
  );
  doc.text(
    'adecuada, no es permitido el uso de aretes, piercings, ni cadenas.',
    LEFT + 3.5,
    noteY + 12.2
  );
}

export function sortRoster(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) => (a.number ?? 9999) - (b.number ?? 9999) || a.name.localeCompare(b.name)
  );
}

/** Genera PDF A4 con las plantillas oficiales (Planilla de Juego o Planilla de Inscripción). */
export async function buildPlanillasPdf(
  kind: PlanillaKind,
  tournament: Tournament,
  pages: PlanillaPage[],
  players: Player[]
): Promise<jsPDF> {
  const [{ jsPDF }, logos] = await Promise.all([import('jspdf'), getOfficialLogos()]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  pages.forEach((page, i) => {
    if (i > 0) doc.addPage();
    if (kind === 'match') {
      drawMatchSheet(doc, tournament, page, players, logos);
    } else {
      const roster = page.team
        ? sortRoster(players.filter((p) => p.team_id === page.team?.id))
        : [];
      drawRosterSheet(doc, page, roster, logos);
    }
  });
  return doc;
}
