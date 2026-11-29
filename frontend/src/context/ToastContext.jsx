import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (tone, message) => {
      const id = nextId.current++;
      setItems((list) => [...list.slice(-2), { id, tone, message }]);
      setTimeout(() => dismiss(id), tone === 'error' ? 9000 : 5000);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ success: (m) => push('success', m), error: (m) => push('error', m) }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-[1200] flex flex-col items-center gap-2 md:inset-x-auto md:right-5 md:bottom-5 md:items-end">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`page-enter pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md px-4 py-3 text-sm shadow-lg ${t.tone === 'error' ? 'bg-danger text-white' : 'bg-ink text-cream'}`}
          >
            {t.tone === 'error' ? <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-clay" aria-hidden />}
            <p className="flex-1">{t.message}</p>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss message" className="cursor-pointer opacity-80 hover:opacity-100">
              <X size={16} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/**
 * Runs a change request with a pending flag, a success message and the server's
 * own error message. Returns [run, pending]; run resolves to true on success.
 */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const busy = useRef(false);
  const run = useCallback(
    async (task, { success, key = true, onDone, onError } = {}) => {
      if (busy.current) return false; // no double submits
      busy.current = true;
      setPending(key);
      try {
        const result = await task();
        const message = typeof success === 'function' ? success(result) : success;
        if (message) toast.success(message);
        await onDone?.(result);
        return true;
      } catch (error) {
        const handled = await onError?.(error);
        if (!handled) toast.error(error.message);
        return false;
      } finally {
        busy.current = false;
        setPending(null);
      }
    },
    [toast],
  );
  return [run, pending];
}
