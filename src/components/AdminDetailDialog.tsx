"use client";

import { type ReactNode } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

type AdminDetailDialogProps = {
  titleId: string;
  title: ReactNode;
  subtitle?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  closeDisabled?: boolean;
  className?: string;
  bodyClassName?: string;
  headerActions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/** Shared accessible frame for record-detail modals across the admin. */
export function AdminDetailDialog({
  titleId,
  title,
  subtitle,
  closeLabel,
  onClose,
  closeDisabled = false,
  className = "",
  bodyClassName = "",
  headerActions,
  footer,
  children,
}: AdminDetailDialogProps) {
  const dialogRef = useDialogFocus<HTMLElement>(true, () => {
    if (!closeDisabled) onClose();
  });

  const requestClose = () => {
    if (!closeDisabled) onClose();
  };

  return (
    <div
      className="admin-detail-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className={`admin-detail-dialog ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="admin-detail-dialog-header">
          <div className="admin-detail-dialog-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="admin-detail-dialog-header-actions">
            {headerActions}
            <button
              type="button"
              className="admin-detail-dialog-close"
              aria-label={closeLabel}
              title={closeLabel}
              disabled={closeDisabled}
              onClick={requestClose}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className={`admin-detail-dialog-body ${bodyClassName}`.trim()}>
          {children}
        </div>
        {footer && <footer className="admin-detail-dialog-footer">{footer}</footer>}
      </section>
    </div>
  );
}
