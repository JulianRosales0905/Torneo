import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

type ToastType = 'success' | 'error';
interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

let nextId = 1;
let emit: ((t: ToastItem) => void) | null = null;

export function toast(message: string, type: ToastType = 'success') {
  emit?.({ id: nextId++, type, message });
}

export const Toaster: React.FC = () => {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const dismiss = (id: number) => setItems((prev) => prev.filter((t) => t.id !== id));
    emit = (t) => {
      setItems((prev) => [...prev.filter((p) => p.message !== t.message), t].slice(-3));
      setTimeout(() => dismiss(t.id), t.type === 'error' ? 7000 : 3000);
    };
    // Red de seguridad: cualquier acción cuyo error no se maneje en su pantalla se avisa aquí
    const onRejection = (e: PromiseRejectionEvent) => {
      toast(
        e.reason instanceof TypeError
          ? 'Sin conexión con el servidor. El cambio no se guardó.'
          : e.reason?.message || 'Ocurrió un error inesperado',
        'error'
      );
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      emit = null;
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return (
    <div
      aria-live="polite"
      className="fixed z-[60] bottom-20 sm:bottom-5 inset-x-3 sm:left-auto sm:right-5 sm:w-96 space-y-2 pointer-events-none"
    >
      {items.map((t) => (
        <div
          key={t.id}
          role={t.type === 'error' ? 'alert' : 'status'}
          className={`toast-in pointer-events-auto flex items-start gap-3 bg-slate-900 border rounded-xl px-4 py-3 shadow-2xl text-sm text-slate-100 ${
            t.type === 'error' ? 'border-rose-500/60' : 'border-emerald-500/60'
          }`}
        >
          {t.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          )}
          <span className="flex-1">{t.message}</span>
          <button
            onClick={() => setItems((prev) => prev.filter((p) => p.id !== t.id))}
            aria-label="Cerrar aviso"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};
