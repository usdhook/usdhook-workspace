import { useEffect, useRef, useState } from 'react';
import type { ToastMessage } from '../../lib/ui';
import { copyToClipboard } from '../../lib/utils';
import type { AdminStrings } from '../i18n';

export type UndoableOptions = {
  text: string;
  applyOptimistic: () => void;
  rollback: () => void;
  commit: (keepalive?: boolean) => Promise<void>;
  durationMs?: number;
};

export function useAdminFeedback(t: AdminStrings) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const pendingUndoRef = useRef<{ timer: number; commit: (keepalive?: boolean) => void; undo: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const setPending = (key: string, on: boolean) => {
    setPendingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const showToast = (kind: 'success' | 'error', text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = String(Date.now());
    setToast({ id, kind, text });
    toastTimerRef.current = window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), 3600);
  };

  const scheduleUndoable = ({
    text,
    applyOptimistic,
    rollback,
    commit,
    durationMs = 5000,
  }: UndoableOptions) => {
    if (pendingUndoRef.current) {
      window.clearTimeout(pendingUndoRef.current.timer);
      const prevCommit = pendingUndoRef.current.commit;
      pendingUndoRef.current = null;
      prevCommit(false);
    }
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);

    applyOptimistic();

    const doCommit = (keepalive = false) => {
      pendingUndoRef.current = null;
      void commit(keepalive);
    };
    const doUndo = () => {
      if (pendingUndoRef.current) {
        window.clearTimeout(pendingUndoRef.current.timer);
        pendingUndoRef.current = null;
      }
      rollback();
      showToast('success', t.undone);
    };

    const timer = window.setTimeout(() => {
      setToast((cur) => (cur?.kind === 'undo' ? null : cur));
      doCommit(false);
    }, durationMs);

    pendingUndoRef.current = { timer, commit: doCommit, undo: doUndo };
    setToast({
      id: String(Date.now()),
      kind: 'undo',
      text,
      undoLabel: t.undo,
      durationMs,
      onUndo: doUndo,
    });
  };

  useEffect(() => {
    const onUnload = () => {
      if (pendingUndoRef.current) {
        window.clearTimeout(pendingUndoRef.current.timer);
        const fn = pendingUndoRef.current.commit;
        pendingUndoRef.current = null;
        fn(true);
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyVal = (key: string, val: string) => {
    void copyToClipboard(val).then((ok) => {
      if (!ok) return;
      setCopiedKey(key);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedKey(''), 1500);
    });
  };

  return {
    toast,
    setToast,
    copiedKey,
    copyVal,
    pendingIds,
    setPending,
    showToast,
    scheduleUndoable,
    pendingUndoRef,
  };
}
