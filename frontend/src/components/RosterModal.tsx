import React, { useState } from 'react';
import { Plus, Trash2, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { Player, Team } from '../types';
import { sortRoster } from '../utils/planillas';
import { useEscapeKey } from '../utils/useEscapeKey';
import { toast } from './Toaster';

interface Row {
  key: number;
  number: string;
  name: string;
}

let nextKey = 1;
const row = (number = '', name = ''): Row => ({ key: nextKey++, number, name });

/** "10 Juan Pérez", "10. Juan Pérez", "10<tab>Juan Pérez" o solo "Juan Pérez". */
function parseLine(line: string): Row | null {
  const match = line.trim().match(/^(?:(\d{1,3})[\s.,;:)-]+)?(.+)$/);
  return match ? row(match[1] || '', match[2].trim()) : null;
}

export const RosterModal: React.FC<{
  team: Team;
  players: Player[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ team, players, onClose, onSaved }) => {
  useEscapeKey(true, onClose);
  const [rows, setRows] = useState<Row[]>(() => [
    ...sortRoster(players.filter((p) => p.team_id === team.id)).map((p) =>
      row(p.number !== null ? String(p.number) : '', p.name)
    ),
    row(),
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const handlePaste = (e: React.ClipboardEvent, key: number) => {
    const text = e.clipboardData.getData('text');
    if (!/\r?\n/.test(text.trim())) return;
    e.preventDefault();
    const pasted = text.split(/\r?\n/).flatMap((l) => parseLine(l) || []);
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.key === key);
      const keepCurrent = prev[idx].name.trim() ? [prev[idx]] : [];
      return [...prev.slice(0, idx), ...keepCurrent, ...pasted, ...prev.slice(idx + 1)];
    });
  };

  const filled = rows.filter((r) => r.name.trim());

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rows.some((r) => r.number !== '' && !r.name.trim())) {
      setError('Hay un número sin nombre de jugador.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.saveRoster(
        team.id,
        filled.map((r) => ({
          name: r.name.trim(),
          number: r.number === '' ? null : Number(r.number),
        }))
      );
      toast('Jugadores guardados');
      onClose();
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la lista');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-sm text-white';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <form
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={`Jugadores de ${team.name}`}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="truncate">{team.name}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {filled.length} {filled.length === 1 ? 'jugador' : 'jugadores'}. Puedes pegar una lista
              completa, un jugador por línea.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-2 overflow-y-auto">
          {rows.map((r, idx) => (
            <div key={r.key} className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                value={r.number}
                onChange={(e) => update(r.key, { number: e.target.value })}
                placeholder="N°"
                aria-label={`Número del jugador ${idx + 1}`}
                className={`${inputClass} w-16 text-center`}
              />
              <input
                value={r.name}
                maxLength={60}
                autoFocus={idx === rows.length - 1}
                onChange={(e) => update(r.key, { name: e.target.value })}
                onPaste={(e) => handlePaste(e, r.key)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (idx === rows.length - 1 && r.name.trim()) setRows((p) => [...p, row()]);
                }}
                placeholder="Nombre y apellido"
                aria-label={`Nombre del jugador ${idx + 1}`}
                className={`${inputClass} flex-1 min-w-0`}
              />
              <button
                type="button"
                onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                aria-label={`Quitar jugador ${idx + 1}`}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, row()])}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-emerald-400 hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Agregar jugador
          </button>
        </div>

        <div className="px-5 py-4 border-t border-slate-800 space-y-3">
          {error && (
            <p role="alert" className="text-sm text-rose-300">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar jugadores'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
