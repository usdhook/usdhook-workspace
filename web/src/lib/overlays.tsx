import React, { useEffect, useRef } from 'react';
import { IconAlert, IconClose } from '../icons';

const overlayStack: symbol[] = [];
const OVERLAY_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

let bodyScrollLockCount = 0;
let prevBodyOverflow = '';

function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (bodyScrollLockCount === 0) {
    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bodyScrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
    if (bodyScrollLockCount === 0) {
      document.body.style.overflow = prevBodyOverflow;
    }
  };
}

function trapTabKey(e: KeyboardEvent, container: HTMLElement | null) {
  if (!container) return;
  const focusables = Array.from(container.querySelectorAll<HTMLElement>(OVERLAY_FOCUSABLE_SELECTOR));
  if (focusables.length === 0) {
    e.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey) {
    if (document.activeElement === first || !container.contains(document.activeElement)) {
      e.preventDefault();
      last.focus();
    }
  } else if (document.activeElement === last || !container.contains(document.activeElement)) {
    e.preventDefault();
    first.focus();
  }
}

export function Modal({
  title,
  onClose,
  onSubmit,
  wide,
  dismissible = true,
  children,
  footer,
}: {
  title: React.ReactNode;
  onClose: () => void;
  onSubmit?: () => void;
  wide?: boolean;
  dismissible?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onSubmitRef = useRef(onSubmit);
  const dismissibleRef = useRef(dismissible);
  onCloseRef.current = onClose;
  onSubmitRef.current = onSubmit;
  dismissibleRef.current = dismissible;

  useEffect(() => {
    const layerId = Symbol('modal');
    overlayStack.push(layerId);
    const releaseScrollLock = acquireBodyScrollLock();
    const prevFocused = document.activeElement as HTMLElement | null;
    const card = cardRef.current;
    if (card) {
      const firstInput = card.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button[data-autofocus]'
      );
      (firstInput || card).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== layerId) return;
      if (e.key === 'Escape') {
        if (!dismissibleRef.current) return;
        e.stopPropagation();
        onCloseRef.current();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSubmitRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onSubmitRef.current();
      } else if (e.key === 'Tab') {
        trapTabKey(e, card);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      const idx = overlayStack.lastIndexOf(layerId);
      if (idx !== -1) overlayStack.splice(idx, 1);
      window.removeEventListener('keydown', onKeyDown);
      releaseScrollLock();
      if (prevFocused && typeof prevFocused.focus === 'function') prevFocused.focus();
    };
  }, []);

  return (
    <div
      className="modal-backdrop anim-fade-in"
      onMouseDown={(e) => { backdropMouseDownRef.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        if (dismissible && backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className={`modal-card anim-scale-in${wide ? ' modal-wide' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>{title}</h3>
          {dismissible && (
            <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close" title="Esc">
              <IconClose size={16} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const layerId = Symbol('drawer');
    overlayStack.push(layerId);
    const releaseScrollLock = acquireBodyScrollLock();
    const prevFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const firstFocusable = panel.querySelector<HTMLElement>(OVERLAY_FOCUSABLE_SELECTOR);
      (firstFocusable || panel).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== layerId) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        trapTabKey(e, panel);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      const idx = overlayStack.lastIndexOf(layerId);
      if (idx !== -1) overlayStack.splice(idx, 1);
      window.removeEventListener('keydown', onKeyDown);
      releaseScrollLock();
      if (prevFocused && typeof prevFocused.focus === 'function') prevFocused.focus();
    };
  }, []);

  return (
    <div
      className="drawer-backdrop anim-fade-in"
      onMouseDown={(e) => { backdropMouseDownRef.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
    >
      <aside ref={panelRef} tabIndex={-1} className="drawer-panel anim-slide-in-right" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="min-w-0">
            <h3 className="drawer-title">{title}</h3>
            {subtitle && <div className="drawer-subtitle">{subtitle}</div>}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close" title="Esc">
            <IconClose size={16} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-footer">{footer}</div>}
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  title,
  description,
  consequences,
  confirmLabel,
  cancelLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      onSubmit={busy ? undefined : onConfirm}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={onConfirm} disabled={busy} data-autofocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-desc">{description}</p>
      {consequences && consequences.length > 0 && (
        <div className={`callout ${danger ? 'callout-danger' : 'callout-warn'} callout-col`}>
          {consequences.map((item, idx) => (
            <div key={idx} className="confirm-consequence-row">
              <span className="confirm-consequence-icon"><IconAlert size={14} /></span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
