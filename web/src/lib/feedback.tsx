import React, { useEffect, useRef, useState } from 'react';
import { IconAlert, IconCheck, IconChevronDown, IconChevronRight, IconMore, IconUndo } from '../icons';

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  secondaryAction?: { label: string; onClick: () => void };
}) {
  return (
    <div className="empty-state-rich">
      {icon && <div className="empty-state-icon">{icon}</div>}
      <div className="empty-state-title">{title}</div>
      {description && <div className="empty-state-desc">{description}</div>}
      {(action || secondaryAction) && (
        <div className="empty-state-actions">
          {action && <button className="btn btn-primary btn-sm" onClick={action.onClick}>{action.label}</button>}
          {secondaryAction && <button className="btn btn-secondary btn-sm" onClick={secondaryAction.onClick}>{secondaryAction.label}</button>}
        </div>
      )}
    </div>
  );
}

export function CollapsibleSection({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: React.ReactNode;
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="collapsible">
      <button type="button" className="collapsible-trigger" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="collapsible-left">
          {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          <span>{title}</span>
        </span>
        {summary && <span className="collapsible-summary">{summary}</span>}
      </button>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}

export type ToastMessage = {
  id: string;
  kind: 'success' | 'error' | 'undo';
  text: string;
  undoLabel?: string;
  durationMs?: number;
  onUndo?: () => void;
};

export function ToastItem({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const isUndo = toast.kind === 'undo' && Boolean(toast.onUndo);
  return (
    <div
      className={`toast anim-toast-in ${
        toast.kind === 'error' ? 'toast-error' : toast.kind === 'success' ? 'toast-success' : 'toast-undo'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="toast-content">
        {toast.kind === 'error' ? <IconAlert size={15} /> : isUndo ? <IconUndo size={15} /> : <IconCheck size={15} />}
        <span className="flex-1">{toast.text}</span>
        {isUndo && (
          <button
            type="button"
            className="toast-undo-btn"
            onClick={() => {
              toast.onUndo?.();
              onDismiss();
            }}
          >
            {toast.undoLabel || 'Undo'}
          </button>
        )}
      </div>
      {isUndo && toast.durationMs && (
        <div className="toast-progress" style={{ animationDuration: `${toast.durationMs}ms` }} />
      )}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 14, radius = 6 }: { width?: string | number; height?: number; radius?: number }) {
  return <span className="skeleton" style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

export function CheckoutSkeleton() {
  return (
    <div className="checkout-canvas">
      <div className="checkout-shell">
        <div className="checkout-card">
          <div className="checkout-header">
            <div className="skel-row-gap-10">
              <Skeleton width={34} height={34} radius={10} />
              <div className="skel-col-gap-6">
                <Skeleton width={110} height={14} />
                <Skeleton width={150} height={11} />
              </div>
            </div>
            <Skeleton width={76} height={24} radius={999} />
          </div>
          <div className="checkout-amount-banner">
            <div className="skel-col-gap-8">
              <Skeleton width={120} height={12} />
              <Skeleton width={170} height={28} />
            </div>
            <Skeleton width={78} height={30} radius={8} />
          </div>
          <div className="checkout-body">
            <div className="stepper">
              <Skeleton height={16} />
              <Skeleton height={16} />
              <Skeleton height={16} />
            </div>
            <div className="skel-row-gap-8">
              <Skeleton width={108} height={32} radius={999} />
              <Skeleton width={108} height={32} radius={999} />
              <Skeleton width={108} height={32} radius={999} />
            </div>
            <div className="qr-stage">
              <Skeleton width={196} height={196} radius={14} />
              <div className="skel-qr-caption">
                <Skeleton height={12} />
              </div>
            </div>
            <Skeleton height={54} radius={12} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminBootSkeleton() {
  return (
    <div className="auth-page">
      <div className="auth-card skel-stack-16">
        <div className="skel-between">
          <Skeleton width={140} height={24} />
          <Skeleton width={68} height={24} />
        </div>
        <Skeleton width="65%" height={20} />
        <Skeleton width="90%" height={13} />
        <Skeleton height={38} radius={8} />
        <Skeleton height={38} radius={8} />
        <Skeleton height={42} radius={8} />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <>
      <div className="kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <div className="kpi-card skel-stack-10" key={i}>
            <Skeleton width="45%" height={12} />
            <Skeleton width="65%" height={26} />
            <Skeleton width="80%" height={11} />
          </div>
        ))}
      </div>
      <div className="panel skel-panel">
        <Skeleton width="30%" height={16} />
        <Skeleton height={44} radius={8} />
        <Skeleton height={44} radius={8} />
        <Skeleton height={44} radius={8} />
      </div>
    </>
  );
}

export type RowActionItem = {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

export function RowActionMenu({ items, ariaLabel = 'More actions' }: { items: RowActionItem[]; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div className="row-menu" ref={wrapRef}>
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-icon-compact"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconMore size={15} />
      </button>
      {open && (
        <div className="row-menu-popover anim-scale-in" role="menu">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`row-menu-item${item.danger ? ' row-menu-item-danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
