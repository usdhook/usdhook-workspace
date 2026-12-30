import { Dispatch, MutableRefObject, RefObject, SetStateAction, useEffect, useRef } from 'react';
import type { ModalKind, NavPage } from '../types';
import type { ConfirmState } from './useAdminOperations';

interface Params {
  authed: boolean;
  demoMode: boolean;
  page: NavPage;
  setPage: (next: NavPage) => void;
  cmdkOpen: boolean;
  setCmdkOpen: Dispatch<SetStateAction<boolean>>;
  shortcutsOpen: boolean;
  setShortcutsOpen: Dispatch<SetStateAction<boolean>>;
  modal: ModalKind;
  confirmState: ConfirmState | null;
  orders: any[];
  webhooks: any[];
  selectedRowIdx: number;
  setSelectedRowIdx: Dispatch<SetStateAction<number>>;
  orderSearchRef: RefObject<HTMLInputElement | null>;
  pendingUndoRef: MutableRefObject<{ timer: number; commit: (keepalive?: boolean) => void; undo: () => void } | null>;
  pageMeta: Record<NavPage, { title: string; cta?: { label: string; onClick: () => void } }>;
  loadDashboard: () => Promise<void>;
  openOrderDrawer: (o: any) => void;
  setInspectedWebhook: Dispatch<SetStateAction<any | null>>;
}

export function useAdminShortcuts({
  authed,
  demoMode,
  page,
  setPage,
  cmdkOpen,
  setCmdkOpen,
  shortcutsOpen,
  setShortcutsOpen,
  modal,
  confirmState,
  orders,
  webhooks,
  selectedRowIdx,
  setSelectedRowIdx,
  orderSearchRef,
  pendingUndoRef,
  pageMeta,
  loadDashboard,
  openOrderDrawer,
  setInspectedWebhook,
}: Params) {
  const gChordRef = useRef<number>(0);

  useEffect(() => {
    if (!authed) return;
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target) && pendingUndoRef.current) {
        e.preventDefault();
        pendingUndoRef.current.undo();
        return;
      }
      if (cmdkOpen || shortcutsOpen || modal || confirmState) return;
      if (isTyping(e.target)) return;

      const key = e.key.toLowerCase();
      if (e.key === '?' || (e.shiftKey && key === '/')) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (key === '/') {
        e.preventDefault();
        if (page !== 'orders') setPage('orders');
        window.setTimeout(() => orderSearchRef.current?.focus(), 30);
        return;
      }
      if (key === 'r' && !e.metaKey && !e.ctrlKey && Date.now() - gChordRef.current > 900) {
        e.preventDefault();
        void loadDashboard();
        return;
      }
      if (key === 'n' && !e.metaKey && !e.ctrlKey && !demoMode) {
        const cta = pageMeta[page]?.cta;
        if (cta) {
          e.preventDefault();
          cta.onClick();
        }
        return;
      }
      if (key === 'g' && !e.metaKey && !e.ctrlKey) {
        gChordRef.current = Date.now();
        return;
      }
      if (Date.now() - gChordRef.current < 900) {
        gChordRef.current = 0;
        const navMap: Record<string, NavPage> = {
          o: 'overview',
          f: 'finance',
          d: 'orders',
          p: 'projects',
          w: 'wallets',
          c: 'chains',
          r: 'orphans',
          h: 'webhooks',
          s: 'settings',
        };
        if (navMap[key]) {
          e.preventDefault();
          setPage(navMap[key]);
          return;
        }
      }
      if (page === 'orders' || page === 'webhooks') {
        const list = page === 'orders' ? orders : webhooks;
        if (list.length === 0) return;
        if (key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedRowIdx((idx) => Math.min(list.length - 1, idx + 1));
        } else if (key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedRowIdx((idx) => Math.max(0, idx <= 0 ? 0 : idx - 1));
        } else if (e.key === 'Enter' && selectedRowIdx >= 0 && selectedRowIdx < list.length) {
          e.preventDefault();
          if (page === 'orders') openOrderDrawer(list[selectedRowIdx]);
          else setInspectedWebhook(list[selectedRowIdx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authed, page, cmdkOpen, shortcutsOpen, modal, confirmState, orders, webhooks, selectedRowIdx, demoMode]);
}
