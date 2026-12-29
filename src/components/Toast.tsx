"use client";
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

type ToastContext = { show: (message: string, type?: 'ok' | 'error') => void };
type ToastItem = { id: number; message: string; type: 'ok' | 'error' };
const Context = createContext<ToastContext | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((message: string, type: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems(current => [...current, { id, message, type }]);
    window.setTimeout(() => setItems(current => current.filter(item => item.id !== id)), 3500);
  }, []);
  const value = useMemo(() => ({ show }), [show]);
  return <Context.Provider value={value}>
    {children}
    <div className="toasts" aria-live="polite" aria-relevant="additions">
      {items.map(item => <div key={item.id} className={'toast ' + item.type}
        role={item.type === 'error' ? 'alert' : 'status'}>{item.message}</div>)}
    </div>
  </Context.Provider>;
}

export const useToast = () => {
  const context = useContext(Context);
  if (!context) throw new Error('ToastProvider missing');
  return context;
};
