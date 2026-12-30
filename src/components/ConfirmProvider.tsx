'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import styles from './ConfirmProvider.module.css';

export type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type PendingConfirm = ConfirmOptions & { resolve: (accepted: boolean) => void };
type ConfirmContextValue = { confirm: (options: ConfirmOptions | string) => Promise<boolean> };
const Context = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const queue = useRef<PendingConfirm[]>([]);
  const active = useRef<PendingConfirm | null>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((input: ConfirmOptions | string) => new Promise<boolean>((resolve) => {
    const options = typeof input === 'string' ? { message: input } : input;
    const next = { title: options.title ?? 'تأیید عملیات', confirmLabel: options.confirmLabel ?? 'تأیید', cancelLabel: options.cancelLabel ?? 'انصراف', danger: options.danger ?? false, ...options, resolve };
    if (active.current) queue.current.push(next);
    else {
      restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      active.current = next;
      setPending(next);
    }
  }), []);

  const finish = useCallback((accepted: boolean) => {
    const current = active.current;
    if (!current) return;
    current.resolve(accepted);
    const next = queue.current.shift() ?? null;
    active.current = next;
    setPending(next);
    if (!next) {
      const target = restoreFocus.current;
      restoreFocus.current = null;
      window.requestAnimationFrame(() => { if (target?.isConnected) target.focus(); });
    }
  }, []);

  useEffect(() => {
    if (!pending) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        // Consume Escape before the editor underneath it can handle the same
        // key and enqueue a second unsaved-changes confirmation.
        event.stopImmediatePropagation();
        finish(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
        .filter((element) => element.getClientRects().length > 0);
      if (!controls.length) { event.preventDefault(); dialogRef.current.focus(); return; }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
    };
  }, [pending, finish]);

  return <Context.Provider value={{ confirm }}>
    {children}
    {pending && <div className={styles.layer} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) finish(false); }}>
      <section ref={dialogRef} className={`${styles.dialog} ${pending.danger ? styles.danger : ''}`} role={pending.danger ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-message" tabIndex={-1} onMouseDown={(event) => event.stopPropagation()}>
        <div className={styles.icon} aria-hidden="true"><AlertTriangle size={21}/></div>
        <div className={styles.copy}>
          <h2 id="confirm-dialog-title">{pending.title}</h2>
          <p id="confirm-dialog-message">{pending.message}</p>
        </div>
        <footer>
          <button ref={cancelRef} type="button" className="ghost" onClick={() => finish(false)}>{pending.cancelLabel}</button>
          <button type="button" className={pending.danger ? styles.dangerButton : styles.primary} onClick={() => finish(true)}>{pending.confirmLabel}</button>
        </footer>
      </section>
    </div>}
  </Context.Provider>;
}

export function useConfirm() {
  const context = useContext(Context);
  if (!context) throw new Error('ConfirmProvider missing');
  return context;
}
