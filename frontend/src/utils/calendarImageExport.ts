import { Court, Match, Team, Tournament } from '../types';
import { formatHour12h, STAGE_LABELS } from './formatters';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines);
    let last = clipped[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    clipped[maxLines - 1] = `${last}…`;
    return clipped;
  }
  return lines;
}

function drawSoccerBall(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.08);
  ctx.strokeStyle = '#0f1f33';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
  ctx.clip();

  const pentR = radius * 0.36;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const px = cx + Math.cos(angle) * pentR;
    const py = cy + Math.sin(angle) * pentR;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#0f1f33';
  ctx.fill();

  ctx.strokeStyle = '#0f1f33';
  ctx.lineWidth = Math.max(1.2, radius * 0.045);
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const sx = cx + Math.cos(angle) * pentR;
    const sy = cy + Math.sin(angle) * pentR;
    const ex = cx + Math.cos(angle) * (radius * 0.78);
    const ey = cy + Math.sin(angle) * (radius * 0.78);

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const ox = cx + Math.cos(angle) * (radius * 0.98);
    const oy = cy + Math.sin(angle) * (radius * 0.98);
    ctx.beginPath();
    ctx.arc(ox, oy, radius * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#0f1f33';
    ctx.fill();
  }
  ctx.restore();
}

function drawMiniCalendarIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.strokeStyle = '#0f1f33';
  ctx.fillStyle = '#0f1f33';
  ctx.lineWidth = 1.6;
  drawRoundedRect(ctx, x, y + 2, size, size - 2, 2.5);
  ctx.stroke();
  ctx.fillRect(x, y + 2, size, 4.5);
  ctx.fillRect(x + 3.5, y, 1.8, 3.5);
  ctx.fillRect(x + size - 5.3, y, 1.8, 3.5);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(x + 3 + c * 3.8, y + 8.5 + r * 3.2, 2, 1.8);
    }
  }
  ctx.restore();
}

function drawClockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.strokeStyle = '#0f1f33';
  ctx.lineWidth = Math.max(1.8, r * 0.16);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - r * 0.55);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.42, cy + r * 0.25);
  ctx.stroke();
  ctx.restore();
}

function drawTrophyIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.fillStyle = '#0f1f33';
  ctx.strokeStyle = '#0f1f33';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.45, cy - s * 0.45);
  ctx.lineTo(cx + s * 0.45, cy - s * 0.45);
  ctx.quadraticCurveTo(cx + s * 0.4, cy + s * 0.1, cx, cy + s * 0.15);
  ctx.quadraticCurveTo(cx - s * 0.4, cy + s * 0.1, cx - s * 0.45, cy - s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - s * 0.45, cy - s * 0.25, s * 0.18, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + s * 0.45, cy - s * 0.25, s * 0.18, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillRect(cx - s * 0.08, cy + s * 0.12, s * 0.16, s * 0.26);
  drawRoundedRect(ctx, cx - s * 0.34, cy + s * 0.36, s * 0.68, s * 0.14, 3);
  ctx.fill();
  ctx.restore();
}

function getLocalDateKey(iso: string | null): string {
  if (!iso) return 'unscheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unscheduled';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getTimeSlotKey(iso: string | null): { sortMin: number; label: string } {
  if (!iso) return { sortMin: 9999, label: 'HORA POR DEFINIR' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { sortMin: 9999, label: 'HORA POR DEFINIR' };
  return {
    sortMin: d.getHours() * 60 + d.getMinutes(),
    label: formatHour12h(d.getHours(), d.getMinutes()),
  };
}

function formatFullSpanishDate(dateKey: string): string {
  if (dateKey === 'unscheduled') return 'POR PROGRAMAR';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString('es-ES', { weekday: 'long' }).toUpperCase();
  const month = dt.toLocaleDateString('es-ES', { month: 'long' }).toUpperCase();
  return `${weekday} ${d} DE ${month}`;
}

function formatShortDateSummary(dateKeys: string[]): string {
  const valid = dateKeys.filter((k) => k !== 'unscheduled').sort();
  if (valid.length === 0) return 'Por definir';
  const parts = valid.map((k) => {
    const [y, m, d] = k.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const mon = dt
      .toLocaleDateString('es-ES', { month: 'short' })
      .replace('.', '')
      .toUpperCase();
    return `${d} ${mon}`;
  });
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

function formatStageTag(m: Match): string {
  if (m.stage === 'group' && m.group_name) return m.group_name;
  if (m.stage === 'league') return `Fecha ${m.round_number}`;
  return STAGE_LABELS[m.stage] || m.stage;
}

export function downloadCalendarAsPng(params: {
  tournament: Tournament;
  matches: Match[];
  teamsMap: Map<string, Team>;
  courtsMap: Map<string, Court>;
}) {
  const { tournament, matches, teamsMap, courtsMap } = params;
  if (matches.length === 0) return;

  // 1. Organize columns by DAY (Sábado 26 de Diciembre, Domingo 27 de Diciembre, Sábado 2 de Enero...)
  //    and inside each day, group matches by TIME SLOT (3:00 PM, 4:00 PM, 6:00 PM...) regardless of group!
  const byDay = new Map<string, Match[]>();
  for (const m of matches) {
    const dk = getLocalDateKey(m.scheduled_at);
    const arr = byDay.get(dk) || [];
    arr.push(m);
    byDay.set(dk, arr);
  }

  const dayKeys = Array.from(byDay.keys()).sort((a, b) => {
    if (a === 'unscheduled') return 1;
    if (b === 'unscheduled') return -1;
    return a.localeCompare(b);
  });

  const columns = dayKeys.map((dk) => {
    const dayMatches = byDay.get(dk) || [];
    const slotsMap = new Map<number, { label: string; matches: Match[] }>();

    for (const m of dayMatches) {
      const { sortMin, label } = getTimeSlotKey(m.scheduled_at);
      const bucket = slotsMap.get(sortMin) || { label, matches: [] };
      bucket.matches.push(m);
      slotsMap.set(sortMin, bucket);
    }

    const timeSlots = Array.from(slotsMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, slot]) => ({
        label: slot.label,
        matches: [...slot.matches].sort((a, b) => {
          const cA = a.court_id ? courtsMap.get(a.court_id)?.name || '' : 'ZZZ';
          const cB = b.court_id ? courtsMap.get(b.court_id)?.name || '' : 'ZZZ';
          return cA.localeCompare(cB);
        }),
      }));

    return {
      dateKey: dk,
      title: formatFullSpanishDate(dk),
      timeSlots,
    };
  });

  // Compute global min/max time
  const scheduledTimesMin: number[] = [];
  for (const m of matches) {
    if (!m.scheduled_at) continue;
    const dt = new Date(m.scheduled_at);
    if (!Number.isNaN(dt.getTime())) {
      scheduledTimesMin.push(dt.getHours() * 60 + dt.getMinutes());
    }
  }
  const minTimeMin = scheduledTimesMin.length > 0 ? Math.min(...scheduledTimesMin) : 15 * 60;
  const maxTimeMin = scheduledTimesMin.length > 0 ? Math.max(...scheduledTimesMin) : 20 * 60;
  const minTimeStr = formatHour12h(Math.floor(minTimeMin / 60), minTimeMin % 60);
  const maxTimeStr = formatHour12h(Math.floor(maxTimeMin / 60), maxTimeMin % 60);

  // Layout geometry (2x Retina)
  const scale = 2;
  const numCols = Math.min(columns.length, 3);
  const numRows = Math.ceil(columns.length / numCols);
  const padX = 36;
  const colGap = 20;
  const colW = 350;
  const headerH = 265;
  const dayBannerH = 52;
  const slotHeaderH = 38;
  const matchRowH = 92;
  const slotBlockGap = 14;
  const footerInfoH = 115;
  const bottomWaveH = 115;

  const contentW = numCols * colW + (numCols - 1) * colGap;
  const canvasW = Math.max(820, contentW + padX * 2);

  const calcColHeight = (col: (typeof columns)[number]) => {
    let h = dayBannerH + 12;
    col.timeSlots.forEach((slot, idx) => {
      h += slotHeaderH + slot.matches.length * matchRowH + 10;
      if (idx < col.timeSlots.length - 1) h += slotBlockGap;
    });
    return h + 6;
  };

  const rowHeights: number[] = [];
  for (let r = 0; r < numRows; r++) {
    const slice = columns.slice(r * numCols, (r + 1) * numCols);
    rowHeights.push(Math.max(...slice.map(calcColHeight), 260));
  }

  const rowGap = 28;
  const totalGridH =
    rowHeights.reduce((acc, h) => acc + h, 0) + Math.max(0, numRows - 1) * rowGap;
  const canvasH = headerH + totalGridH + footerInfoH + bottomWaveH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW * scale;
  canvas.height = canvasH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // =========================================================================
  // 1. LIGHT POSTER BACKGROUND + NET + DECORATIVE WAVES
  // =========================================================================
  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasH);
  bgGrad.addColorStop(0, '#eef2f6');
  bgGrad.addColorStop(0.5, '#f8fafc');
  bgGrad.addColorStop(1, '#e6ecf2');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Top-left soccer net pattern
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.4;
  for (let i = -6; i < 14; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 32, 0);
    ctx.quadraticCurveTo(i * 22 + 40, 120, i * 10 - 60, 250);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * 26);
    ctx.quadraticCurveTo(130, i * 22 + 30, 340, i * 10 - 50);
    ctx.stroke();
  }
  ctx.restore();

  // Top-right flowing light-gray wave
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(canvasW * 0.62, 0);
  ctx.bezierCurveTo(canvasW * 0.78, 55, canvasW * 0.9, 105, canvasW, 55);
  ctx.lineTo(canvasW, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(canvasW * 0.72, 0);
  ctx.bezierCurveTo(canvasW * 0.85, 85, canvasW * 0.94, 120, canvasW, 85);
  ctx.lineTo(canvasW, 130);
  ctx.bezierCurveTo(canvasW * 0.9, 155, canvasW * 0.78, 90, canvasW * 0.68, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(100, 116, 139, 0.14)';
  ctx.fill();
  ctx.restore();

  // =========================================================================
  // 2. HEADER (SOCCER BALL + TITLE + SUBTITLE + PILL)
  // =========================================================================
  const centerX = canvasW / 2;

  ctx.strokeStyle = '#0f1f33';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(centerX - 280, 56);
  ctx.lineTo(centerX - 66, 56);
  ctx.moveTo(centerX + 66, 56);
  ctx.lineTo(centerX + 280, 56);
  ctx.stroke();

  drawSoccerBall(ctx, centerX, 56, 36);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0c1a2e';
  ctx.font = '800 66px "Bebas Neue", Impact, system-ui, sans-serif';
  ctx.fillText(tournament.name.toUpperCase(), centerX, 154);

  ctx.fillStyle = '#1e293b';
  ctx.font = '600 20px "Source Sans 3", system-ui, sans-serif';
  ctx.fillText('C A L E N D A R I O   O F I C I A L   D E   P A R T I D O S', centerX, 188);

  const validDaysCount = dayKeys.filter((k) => k !== 'unscheduled').length || 1;
  const pillText = `${matches.length} PARTIDOS  •  ${validDaysCount} ${
    validDaysCount === 1 ? 'JORNADA' : 'JORNADAS'
  }`;
  ctx.font = '700 18px "Source Sans 3", system-ui, sans-serif';
  const pillW = Math.max(360, ctx.measureText(pillText).width + 64);
  const pillH = 38;
  const pillY = 204;

  ctx.strokeStyle = '#0f1f33';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + 10, pillY + pillH / 2);
  ctx.lineTo(centerX - pillW / 2 - 20, pillY + pillH / 2);
  ctx.moveTo(centerX + pillW / 2 + 20, pillY + pillH / 2);
  ctx.lineTo(canvasW - padX - 10, pillY + pillH / 2);
  ctx.stroke();

  drawRoundedRect(ctx, centerX - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = '#0c1a2e';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillText(pillText, centerX, pillY + 25);

  // =========================================================================
  // 3. DAY COLUMNS -> TIME-SLOT CARDS (PARALLEL MATCHES TOGETHER!)
  // =========================================================================
  let cursorY = headerH;

  for (let r = 0; r < numRows; r++) {
    const slice = columns.slice(r * numCols, (r + 1) * numCols);
    const rowContentW = slice.length * colW + (slice.length - 1) * colGap;
    const rowStartX = (canvasW - rowContentW) / 2;

    slice.forEach((col, cIdx) => {
      const colX = rowStartX + cIdx * (colW + colGap);
      let y = cursorY;

      // Dark Navy Day Banner Header
      drawTopRoundedRect(ctx, colX, y, colW, dayBannerH, 14);
      ctx.fillStyle = '#0c1a2e';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px "Bebas Neue", Impact, system-ui, sans-serif';
      ctx.fillText(col.title, colX + colW / 2, y + 34);

      y += dayBannerH + 12;

      // Time-Slot Cards inside this day
      col.timeSlots.forEach((slot, sIdx) => {
        const blockH = slotHeaderH + slot.matches.length * matchRowH + 10;

        // White rounded card with subtle slate border
        drawRoundedRect(ctx, colX, y, colW, blockH, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Time-Slot Header bar (e.g. "🕒 3:00 PM" + "2 PARTIDOS")
        drawRoundedRect(ctx, colX + 6, y + 6, colW - 12, slotHeaderH - 8, 8);
        ctx.fillStyle = '#e2e8f0';
        ctx.fill();

        drawClockIcon(ctx, colX + 24, y + 21, 7.5);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#0c1a2e';
        ctx.font = '800 14px "Source Sans 3", system-ui, sans-serif';
        ctx.fillText(slot.label, colX + 38, y + 25);

        if (slot.matches.length > 1) {
          ctx.textAlign = 'right';
          ctx.fillStyle = '#475569';
          ctx.font = '700 11px "Source Sans 3", system-ui, sans-serif';
          ctx.fillText(`${slot.matches.length} EN PARALELO`, colX + colW - 16, y + 24);
        }

        // Matches at this exact time slot (Cancha 1, Cancha 2...)
        let my = y + slotHeaderH + 4;
        slot.matches.forEach((m, mIdx) => {
          const home = m.home_team_id ? teamsMap.get(m.home_team_id) : null;
          const away = m.away_team_id ? teamsMap.get(m.away_team_id) : null;
          const court = m.court_id ? courtsMap.get(m.court_id) : null;

          if (mIdx > 0) {
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(colX + 14, my);
            ctx.lineTo(colX + colW - 14, my);
            ctx.stroke();
          }

          const midX = colX + colW / 2;
          const teamBoxW = colW / 2 - 42;
          const vsBoxW = 46;
          const vsBoxH = 30;
          const vsY = my + 12;

          // Center VS / Score Box
          drawRoundedRect(ctx, midX - vsBoxW / 2, vsY, vsBoxW, vsBoxH, 7);
          ctx.fillStyle = m.status === 'finished' ? '#0c1a2e' : '#e2e8f0';
          ctx.fill();

          ctx.textAlign = 'center';
          ctx.fillStyle = m.status === 'finished' ? '#34d399' : '#0c1a2e';
          ctx.font = '800 15px "Source Sans 3", system-ui, sans-serif';
          const centerText =
            m.home_score !== null && m.away_score !== null
              ? `${m.home_score}-${m.away_score}${
                  m.home_penalties != null && m.away_penalties != null
                    ? ` (${m.home_penalties}-${m.away_penalties} pen.)`
                    : ''
                }`
              : 'VS';
          ctx.fillText(centerText, midX, vsY + 20);

          // Left Team Name
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 13px "Source Sans 3", system-ui, sans-serif';
          const homeLines = wrapText(ctx, home?.name || 'Por definir', teamBoxW, 3);
          const homeStartY = vsY + 15 - ((homeLines.length - 1) * 15) / 2;
          ctx.textAlign = 'center';
          homeLines.forEach((line, li) => {
            ctx.fillText(line, colX + 14 + teamBoxW / 2, homeStartY + li * 15 + 4);
          });

          // Right Team Name
          const awayLines = wrapText(ctx, away?.name || 'Por definir', teamBoxW, 3);
          const awayStartY = vsY + 15 - ((awayLines.length - 1) * 15) / 2;
          awayLines.forEach((line, li) => {
            ctx.fillText(line, colX + colW - 14 - teamBoxW / 2, awayStartY + li * 15 + 4);
          });

          // Dark-navy Pill under VS: Court + Group/Stage (e.g. "Cancha 1 · Grupo A")
          const courtText = court ? court.name : 'Sin cancha';
          const stageText = formatStageTag(m);
          const metaPillText = `${courtText}  ·  ${stageText}`;
          ctx.font = '700 11px "Source Sans 3", system-ui, sans-serif';
          const tPillW = Math.min(colW - 36, ctx.measureText(metaPillText).width + 24);
          const tPillH = 22;
          const tPillY = my + 56;

          drawRoundedRect(ctx, midX - tPillW / 2, tPillY, tPillW, tPillH, 11);
          ctx.fillStyle = '#0c1a2e';
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(metaPillText, midX, tPillY + 15);

          my += matchRowH;
        });

        y += blockH + (sIdx < col.timeSlots.length - 1 ? slotBlockGap : 0);
      });
    });

    cursorY += rowHeights[r] + rowGap;
  }

  // =========================================================================
  // 4. BOTTOM INFO STRIP (FECHAS | HORARIOS | ¡Que comience el torneo!)
  // =========================================================================
  const infoY = headerH + totalGridH + 18;
  const col3W = (canvasW - padX * 2) / 3;

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(padX + col3W, infoY + 8);
  ctx.lineTo(padX + col3W, infoY + 72);
  ctx.moveTo(padX + col3W * 2, infoY + 8);
  ctx.lineTo(padX + col3W * 2, infoY + 72);
  ctx.stroke();

  // Section 1: FECHAS
  const s1X = padX + 24;
  drawMiniCalendarIcon(ctx, s1X, infoY + 16, 30);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0c1a2e';
  ctx.font = '800 17px "Source Sans 3", system-ui, sans-serif';
  ctx.fillText('FECHAS', s1X + 44, infoY + 28);
  ctx.font = '700 15px "Source Sans 3", system-ui, sans-serif';
  ctx.fillStyle = '#1e293b';
  const dateLines = wrapText(ctx, formatShortDateSummary(dayKeys), col3W - 80, 2);
  dateLines.forEach((l, i) => ctx.fillText(l, s1X + 44, infoY + 50 + i * 19));

  // Section 2: HORARIOS
  const s2X = padX + col3W + 24;
  drawClockIcon(ctx, s2X + 16, infoY + 34, 16);
  ctx.fillStyle = '#0c1a2e';
  ctx.font = '800 17px "Source Sans 3", system-ui, sans-serif';
  ctx.fillText('HORARIOS', s2X + 46, infoY + 28);
  ctx.font = '700 15px "Source Sans 3", system-ui, sans-serif';
  ctx.fillStyle = '#1e293b';
  ctx.fillText(`Desde las ${minTimeStr}`, s2X + 46, infoY + 50);
  ctx.fillText(`hasta las ${maxTimeStr}`, s2X + 46, infoY + 69);

  // Section 3: ¡Que comience el torneo!
  const s3X = padX + col3W * 2 + 28;
  drawTrophyIcon(ctx, s3X + 20, infoY + 36, 42);
  ctx.fillStyle = '#0c1a2e';
  ctx.font = 'italic 800 22px "Source Sans 3", system-ui, sans-serif';
  ctx.fillText('¡Que comience', s3X + 56, infoY + 36);
  ctx.fillText('el torneo!', s3X + 56, infoY + 62);

  // =========================================================================
  // 5. BOTTOM DECORATIVE WAVE & SOCCER BALL
  // =========================================================================
  const waveBaseY = canvasH - bottomWaveH;

  ctx.beginPath();
  ctx.moveTo(0, waveBaseY + 18);
  ctx.bezierCurveTo(
    canvasW * 0.3,
    waveBaseY + 95,
    canvasW * 0.72,
    waveBaseY + 85,
    canvasW,
    waveBaseY + 5
  );
  ctx.lineTo(canvasW, canvasH);
  ctx.lineTo(0, canvasH);
  ctx.closePath();
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, waveBaseY + 38);
  ctx.bezierCurveTo(
    canvasW * 0.35,
    waveBaseY + 110,
    canvasW * 0.75,
    waveBaseY + 98,
    canvasW,
    waveBaseY + 42
  );
  ctx.lineTo(canvasW, canvasH);
  ctx.lineTo(0, canvasH);
  ctx.closePath();
  ctx.fillStyle = '#0c1a2e';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, waveBaseY + 54);
  ctx.bezierCurveTo(
    canvasW * 0.36,
    waveBaseY + 122,
    canvasW * 0.76,
    waveBaseY + 108,
    canvasW,
    waveBaseY + 58
  );
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawSoccerBall(ctx, 74, canvasH - 12, 86);

  // Trigger download
  const slug = tournament.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const link = document.createElement('a');
  link.download = `calendario-${slug || 'torneo'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
