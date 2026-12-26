/**
 * Script independiente de Keep-Alive para Render + Supabase.
 * Uso: npm run keep-alive
 * Opcional: KEEP_ALIVE_URL=https://torneo-npcr.onrender.com npm run keep-alive
 */

const targetUrl = (
  process.env.KEEP_ALIVE_URL || 'https://torneo-npcr.onrender.com'
).replace(/\/$/, '');
const intervalMs = Number(process.env.KEEP_ALIVE_INTERVAL_MS || 10 * 60 * 1000);

async function doPing() {
  const started = Date.now();
  try {
    const res = await fetch(`${targetUrl}/api/ping`);
    const body = await res.text();
    console.log(
      `[${new Date().toISOString()}] PING ${res.status} (${Date.now() - started}ms): ${body}`
    );
  } catch (err) {
    console.error(
      `[${new Date().toISOString()}] PING ERROR:`,
      err instanceof Error ? err.message : err
    );
  }
}

console.log(`Keep-Alive iniciado -> ${targetUrl}/api/ping cada ${Math.round(intervalMs / 60000)} min`);
doPing();
setInterval(doPing, intervalMs);
