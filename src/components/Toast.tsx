import { createContext, useCallback, useContext, useRef, useState } from 'react';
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
