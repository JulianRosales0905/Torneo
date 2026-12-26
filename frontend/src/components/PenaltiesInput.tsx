import React from 'react';

export interface PenaltiesDraft {
  home: string;
  away: string;
}

/** true si hay un ganador válido en la tanda. */
export function penaltiesDecided(p: PenaltiesDraft): boolean {
  return p.home !== '' && p.away !== '' && Number(p.home) !== Number(p.away);
}

export const PenaltiesInput: React.FC<{
  value: PenaltiesDraft;
  onChange: (v: PenaltiesDraft) => void;
  homeName: string;
  awayName: string;
}> = ({ value, onChange, homeName, awayName }) => {
  const field = (side: 'home' | 'away', name: string) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={50}
      value={value[side]}
      onChange={(e) => onChange({ ...value, [side]: e.target.value })}
      aria-label={`Penales de ${name}`}
      className="w-14 text-center text-lg font-bold bg-slate-950 border border-slate-700 rounded-lg py-1 text-white tabular-nums"
    />
  );

  return (
    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2.5 flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-bold text-amber-300">Definición por penales</p>
        <p className="text-[11px] text-slate-400">Empate en llave: el ganador avanza</p>
      </div>
      <div className="flex items-center gap-2 text-slate-400">
        {field('home', homeName)}-{field('away', awayName)}
      </div>
    </div>
  );
};
