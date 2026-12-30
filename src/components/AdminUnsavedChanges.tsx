'use client';

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useConfirm } from './ConfirmProvider';

type Guard = { key: string; label: string; dirty: boolean };
type Register = (guard: Guard) => () => void;
type ContextValue = { register: Register; confirmNavigation: () => Promise<boolean> };
const Context = createContext<ContextValue | null>(null);

export function AdminUnsavedChangesProvider({ children }: { children: ReactNode }) {
  const { confirm } = useConfirm();
  const activeGuard = useRef<Guard | null>(null);
  const register = useCallback<Register>((guard) => {
    activeGuard.current = guard;
    return () => {
      if (activeGuard.current?.key === guard.key) activeGuard.current = null;
    };
  }, []);
  const confirmNavigation = useCallback(async () => {
    const guard = activeGuard.current;
    if (!guard?.dirty) return true;
    return confirm({
      title: 'تغییر ذخیره‌نشده',
      message: `در «${guard.label}» تغییر ذخیره‌نشده دارید. اگر صفحه را عوض کنید، این تغییرها از دست می‌روند. ادامه می‌دهید؟`,
      confirmLabel: 'خروج بدون ذخیره',
      danger: true,
    });
  }, [confirm]);

  return <Context.Provider value={{ register, confirmNavigation }}>{children}</Context.Provider>;
}

export function useAdminUnsavedChanges(key: string, dirty: boolean, label: string) {
  const context = useContext(Context);
  useEffect(() => context?.register({ key, dirty, label }), [context, dirty, key, label]);
}

export function useAdminNavigationConfirmation() {
  const context = useContext(Context);
  return context?.confirmNavigation ?? (async () => true);
}
