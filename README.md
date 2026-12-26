# TorneoPro — Gestión de Torneos, Canchas, Cruces y Rankings

Aplicación Full-Stack (**React + Vite + TypeScript** + **Node.js + Express + TypeScript**) preparada para **Supabase (PostgreSQL)** con modo demo local incluido para probar de inmediato.

## Funcionalidades incluidas
- **Gestión de Torneos configurables:** Liga (todos contra todos), Fase de Grupos + Playoffs, o Eliminación Directa (Llaves). Sistema de puntos (Victoria/Empate/Derrota) y duración de partido configurables.
- **Gestión de Canchas:** alta, edición, superficie, ubicación, activar/desactivar y conteo de partidos asignados.
- **Gestión de Equipos:** alta, edición, color distintivo y asignación de grupo (`Grupo A`, `Grupo B`, etc.).
- **Generador Automático de Cruces (Fixture):**
  - Liga todos contra todos (ida o ida y vuelta)
  - Fase de grupos (todos contra todos por grupo)
  - Llaves de eliminación directa (Octavos, Cuartos, Semifinales, Final)
  - Playoffs automáticos desde la tabla de grupos (ej. 1°A vs 2°B, 1°B vs 2°A)
  - Avance automático de ganadores a la siguiente ronda eliminatoria
- **Editor de Partidos con Detector de Conflictos:** modifica equipos, cancha, fecha/hora y marcador. Avisa automáticamente si hay choque de horario en la misma cancha o con el mismo equipo.
- **Tabla de Posiciones (Rankings):** cálculo automático de `PJ, PG, PE, PP, GF, GC, DG, PTS` y últimos 5 resultados, con desempate por Puntos → Diferencia de Goles → Goles a Favor → Partidos Ganados.

- **Planillas en PDF:** planilla de partido por equipo (goles, tarjetas, marcador y firmas) y planilla de inscripción, para descargar o imprimir por equipo, partido o jornada.
- **Jugadores por equipo:** lista con número y nombre; sale impresa en las planillas y permite registrar goles con un toque.
- **Goleadores y tarjetas:** goles, autogoles, amarillas y rojas por jugador desde el Marcador o el diálogo de resultado, con sugerencia de nombres ya usados.
- **Estadísticas:** tabla de goleadores, tarjetas, mejor ataque y defensa, mayor goleada y rendimiento por equipo.
- **Llaves completas:** definición por penales, partido por el tercer puesto y elección de día y hora para cada ronda.
- **Compartir y exportar:** tabla como texto para WhatsApp o como CSV para Excel.
- **Actualización automática:** la pantalla se sincroniza cada 30 segundos y al volver a la pestaña.

> **¿Ya tenías la base de datos en Supabase?** Ejecuta `supabase/migration_events_penalties.sql` en el SQL Editor para activar jugadores, goleadores, tarjetas y penales. Sin ella, el resto de la aplicación funciona igual.

---

## Estructura del proyecto
```text
torneo/
├── supabase/
│   ├── schema.sql        # Esquema PostgreSQL completo (tablas, índices, triggers y vista de posiciones)
│   └── seed.sql          # Datos de ejemplo opcionales para Supabase
├── backend/              # API REST en Node.js + Express + TypeScript
└── frontend/             # Interfaz web en React + Vite + TypeScript + Tailwind CSS
```

---

## Cómo ejecutarlo ahora mismo (Modo Demo Local)

1. **Backend:**
   ```powershell
   cd backend
   npm install
   npm run dev
   ```
   Arranca en `http://localhost:4000` usando `backend/data/local-db.json` precargado con datos de ejemplo.

2. **Frontend (en otra terminal):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Abre `http://localhost:5173`.

---

## Cómo conectar con Supabase (PostgreSQL)

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Ve a **SQL Editor → New Query**, pega el contenido de `supabase/schema.sql` y haz clic en **Run**.
   - *(Opcional)* Ejecuta también `supabase/seed.sql` si quieres cargar canchas y equipos de prueba.
3. Ve a **Project Settings → API** y copia:
   - **Project URL** (`SUPABASE_URL`)
   - **service_role secret key** (`SUPABASE_SERVICE_ROLE_KEY`)
4. Crea el archivo `backend/.env` basado en `backend/.env.example`:
   ```env
   PORT=4000
   SUPABASE_URL=https://tu-proyecto.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=tu-service-role-key
   ```
5. Reinicia el backend (`npm run dev`). Verás en consola y en la esquina superior de la app el indicador **Supabase DB**.
