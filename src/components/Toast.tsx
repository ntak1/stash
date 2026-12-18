import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface ToastState {
  id: number;
  text: string;
  undo?: () => void;
}

const Ctx = createContext<(text: string, undo?: () => void, ms?: number) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, undo?: () => void, ms = 10_000) => {
    window.clearTimeout(timer.current);
    const id = Date.now();
    setToast({ id, text, undo });
    timer.current = window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), ms);
  }, []);
  // Surface unexpected errors instead of leaving a button that seems to do nothing.
  useEffect(() => {
    const onError = (e: PromiseRejectionEvent) => {
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
      show(t('common.unexpectedError', { message: msg }));
    };
    window.addEventListener('unhandledrejection', onError);
    return () => window.removeEventListener('unhandledrejection', onError);
  }, [show, t]);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            {toast.undo && (
              <button
                className="toast-action"
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
              >
                {t('common.undo')}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
