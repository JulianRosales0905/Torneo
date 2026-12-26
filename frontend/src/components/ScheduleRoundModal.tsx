import React, { useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';

interface ScheduleRoundModalProps {
  title: string;
  defaultDate: string;
  defaultHour: number;
  offerThirdPlace: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (opts: { date: string; hour: number; thirdPlace: boolean }) => void;
}

/** Pide día y hora de inicio antes de crear la siguiente ronda eliminatoria. */
export const ScheduleRoundModal: React.FC<ScheduleRoundModalProps> = ({
  title,
  defaultDate,
  defaultHour,
  offerThirdPlace,
  busy,
  error,
  onClose,
  onConfirm,
}) => {
  const [date, setDate] = useState(defaultDate);
  const [hour, setHour] = useState(defaultHour);
  const [thirdPlace, setThirdPlace] = useState(false);
  useEscapeKey(true, onClose);

  const fieldClass =
    'w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm({ date, hour, thirdPlace });
        }}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-emerald-400" />
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="bg-rose-500/10 border border-rose-500/30 text-rose-300 px-3 py-2.5 rounded-lg text-sm"
            >
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-400 space-y-1">
              <span>Día de juego</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="text-xs font-medium text-slate-400 space-y-1">
              <span>Primer turno</span>
              <select
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
                className={fieldClass}
              >
                {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                  <option key={h} value={h}>
                    {h % 12 || 12}:00 {h >= 12 ? 'PM' : 'AM'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {offerThirdPlace && (
            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={thirdPlace}
                onChange={(e) => setThirdPlace(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              Crear también el partido por el tercer puesto
            </label>
          )}
          <p className="text-xs text-slate-400">
            Se asigna la primera cancha libre desde esa hora. Después puedes cambiar cada partido en
            Partidos y Cruces.
          </p>
        </div>
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
          >
            {busy ? 'Creando...' : 'Crear ronda'}
          </button>
        </div>
      </form>
    </div>
  );
};
