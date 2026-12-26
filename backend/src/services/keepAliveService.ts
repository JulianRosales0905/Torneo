import { repo } from '../db';

const DEFAULT_INTERVAL_MS = 10 * 60 * 1000; // 10 minutos

export async function pingDatabase(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    await repo.listCourts();
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unknown DB error',
    };
  }
}

/**
 * Keeps both Render Web Service and Supabase PostgreSQL warm with a lightweight
 * periodic ping every 10 minutes (only active when RENDER_EXTERNAL_URL or KEEP_ALIVE_URL is set).
 */
export function startKeepAlive(): void {
  const baseUrl = (
    process.env.KEEP_ALIVE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    ''
  )
    .trim()
    .replace(/\/$/, '');

  const intervalMs = Number(process.env.KEEP_ALIVE_INTERVAL_MS || DEFAULT_INTERVAL_MS);

  if (!baseUrl) {
    console.log('[KeepAlive] Modo local detectado (sin RENDER_EXTERNAL_URL); keep-alive HTTP desactivado.');
    return;
  }

  console.log(
    `[KeepAlive] Activado cada ${Math.round(intervalMs / 60000)} min -> ${baseUrl}/api/ping`
  );

  const timer = setInterval(async () => {
    try {
      const res = await fetch(`${baseUrl}/api/ping`, { method: 'GET' });
      if (!res.ok) {
        console.warn(`[KeepAlive] Ping devolvió HTTP ${res.status}`);
      } else {
        console.log(`[KeepAlive] OK (${new Date().toISOString()})`);
      }
    } catch (err) {
      console.warn(
        '[KeepAlive] Error en ping:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }, intervalMs);

  // Do not block graceful process shutdown
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}
