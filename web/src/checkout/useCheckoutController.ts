import { useEffect, useRef, useState } from 'react';
import { copyToClipboard } from '../lib/utils';
import {
  CHECKOUT_I18N,
  detectCheckoutLang,
  getCheckoutHtmlLang,
  saveCheckoutLang,
  toDemoLang,
} from './i18n';
import type { CheckoutLang, CheckoutState, PayMode } from './types';
import { executeBrowserWalletTransfer } from './wallet';

export function useCheckoutController(
  token: string,
  onSyncDemoLang?: (lang: 'zh' | 'en') => void,
) {
  const [lang, setLang] = useState<CheckoutLang>(() => detectCheckoutLang());
  const handleLangChange = (next: CheckoutLang) => {
    setLang(next);
    saveCheckoutLang(next);
    onSyncDemoLang?.(toDemoLang(next));
  };

  const [payMode, setPayMode] = useState<PayMode>('transfer');
  const [state, setState] = useState<CheckoutState | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletTxHash, setWalletTxHash] = useState('');
  const [walletErr, setWalletErr] = useState('');
  const [autoSelected, setAutoSelected] = useState(false);
  const [connMode, setConnMode] = useState<'live' | 'polling' | 'offline'>('live');
  const [selectingChannel, setSelectingChannel] = useState(false);
  const [optimisticChannel, setOptimisticChannel] = useState<{ chain: string; asset: string } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [locallyExpired, setLocallyExpired] = useState(false);
  const [lastUsedChannel, setLastUsedChannel] = useState<string>(
    () => localStorage.getItem('usdhook_last_channel') || '',
  );

  const terminalRef = useRef(false);
  const selectingRef = useRef(false);
  const applyStateRef = useRef<(next: CheckoutState) => void>(() => {});
  const fetchStateRef = useRef<() => Promise<void>>(async () => {});
  const copyTimerRef = useRef<number | null>(null);

  const hasEVMWallet = typeof window !== 'undefined' && Boolean((window as any).ethereum);
  const hasTronWallet = typeof window !== 'undefined' && Boolean((window as any).tronWeb || (window as any).tronLink);
  const t = CHECKOUT_I18N[lang];
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    document.documentElement.lang = getCheckoutHtmlLang(lang);
    const titlePrefix = state?.project_name || 'USDHook';
    document.title = `${titlePrefix} · ${t.checkout}`;
  }, [lang, state?.project_name, t.checkout]);

  useEffect(() => {
    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let esReconnectTimer: number | null = null;
    let esRetryMs = 3000;
    let lastWakeSyncMs = 0;
    let closed = false;
    terminalRef.current = false;
    setLocallyExpired(false);

    const isTerminalStatus = (s?: string) =>
      s === 'paid' || s === 'overpaid' || s === 'expired' || s === 'cancelled';

    const stopPolling = () => {
      if (pollTimer) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const stopStreams = () => {
      es?.close();
      es = null;
      stopPolling();
      if (esReconnectTimer) {
        window.clearTimeout(esReconnectTimer);
        esReconnectTimer = null;
      }
    };

    const applyState = (next: CheckoutState) => {
      if (closed) return;
      setState(next);
      setError('');
      if (next.status === 'created' || next.status === 'pending') {
        if (typeof next.remaining_seconds === 'number' && Number.isFinite(next.remaining_seconds)) {
          setDeadlineMs(Date.now() + Math.max(0, next.remaining_seconds) * 1000);
          setLocallyExpired(next.remaining_seconds <= 0);
        } else if (next.expires_at) {
          const parsed = Date.parse(next.expires_at);
          setDeadlineMs(Number.isNaN(parsed) ? null : parsed);
          setLocallyExpired(!Number.isNaN(parsed) && parsed <= Date.now());
        } else {
          setDeadlineMs(null);
          setLocallyExpired(false);
        }
      } else {
        setDeadlineMs(null);
        setLocallyExpired(false);
      }
      if (isTerminalStatus(next.status)) {
        terminalRef.current = true;
        stopStreams();
      }
    };
    applyStateRef.current = applyState;

    const fetchState = async () => {
      if (closed || terminalRef.current) return;
      try {
        const res = await fetch(`/v1/checkout/${token}/state`);
        if (res.status === 404 || res.status === 410) {
          terminalRef.current = true;
          stopStreams();
          setError(tRef.current.orderNotFound);
          return;
        }
        if (!res.ok) throw new Error(tRef.current.checkoutError);
        applyState((await res.json()) as CheckoutState);
        setConnMode((cur) => (cur === 'offline' ? (es ? 'live' : 'polling') : cur));
      } catch (e: any) {
        if (!closed && !terminalRef.current) {
          setConnMode('offline');
          setError(e.message || tRef.current.checkoutError);
        }
      }
    };
    fetchStateRef.current = fetchState;

    const startPolling = () => {
      if (closed || terminalRef.current || pollTimer) return;
      setConnMode('polling');
      void fetchState();
      pollTimer = window.setInterval(fetchState, 4000);
    };

    const connectSSE = () => {
      if (closed || terminalRef.current) return;
      if (typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      if (es) {
        es.close();
        es = null;
      }
      setConnMode('live');
      es = new EventSource(`/v1/checkout/${token}/events`);
      es.onopen = () => {
        esRetryMs = 3000;
        setConnMode('live');
        stopPolling();
      };
      es.onmessage = (ev) => {
        try {
          setConnMode('live');
          applyState(JSON.parse(ev.data) as CheckoutState);
        } catch {
          // ignore malformed frames
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        if (closed || terminalRef.current) return;
        startPolling();
        if (!esReconnectTimer) {
          const delay = esRetryMs;
          esRetryMs = Math.min(esRetryMs * 2, 30000);
          esReconnectTimer = window.setTimeout(() => {
            esReconnectTimer = null;
            if (!closed && !terminalRef.current) connectSSE();
          }, delay);
        }
      };
    };

    connectSSE();

    const onWake = () => {
      if (closed || terminalRef.current) return;
      if (document.visibilityState !== 'visible') return;
      const nowMs = Date.now();
      if (nowMs - lastWakeSyncMs < 1500) return;
      lastWakeSyncMs = nowMs;
      void fetchState();
      if (!es && !pollTimer) connectSSE();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);

    return () => {
      closed = true;
      stopStreams();
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [token, reloadNonce]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyText = (key: string, val: string) => {
    void copyToClipboard(val).then((ok) => {
      if (!ok) return;
      setCopied(key);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(''), 1800);
    });
  };

  const selectChannel = async (chain: string, asset: string) => {
    if (selectingRef.current || selectingChannel || walletBusy) return;
    selectingRef.current = true;
    setError('');
    setWalletErr('');
    setWalletTxHash('');
    setOptimisticChannel({ chain, asset });
    setSelectingChannel(true);
    try {
      const res = await fetch(`/v1/checkout/${token}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain, asset }),
      });
      const rawText = await res.text();
      let data: any = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      if (!res.ok) {
        setError(
          data?.error ||
            (res.status >= 500
              ? `${t.selectNetworkFailed} (HTTP ${res.status})`
              : t.selectNetworkFailed),
        );
        return;
      }
      if (!data || typeof data !== 'object') {
        setError(t.selectNetworkFailed);
        return;
      }
      applyStateRef.current(data as CheckoutState);
      const key = `${chain}:${asset}`;
      setLastUsedChannel(key);
      localStorage.setItem('usdhook_last_channel', key);
    } catch (e: any) {
      setError(e?.message || t.networkError);
    } finally {
      selectingRef.current = false;
      setOptimisticChannel(null);
      setSelectingChannel(false);
    }
  };

  useEffect(() => {
    if (
      !autoSelected &&
      state &&
      state.status === 'created' &&
      !state.receive_address &&
      state.available_channels &&
      state.available_channels.length === 1 &&
      (state.remaining_seconds || 0) > 0
    ) {
      setAutoSelected(true);
      const only = state.available_channels[0];
      void selectChannel(only.chain, only.asset);
    }
  }, [state, autoSelected]);

  const payWithWallet = async () => {
    if (!state) return;
    setWalletErr('');
    setWalletBusy(true);
    try {
      const txHash = await executeBrowserWalletTransfer(state, t);
      setWalletTxHash(txHash);
    } catch (e: any) {
      setWalletErr(e?.message || t.walletTxFailed);
    } finally {
      setWalletBusy(false);
    }
  };

  const retryConnection = () => {
    setError('');
    setReloadNonce((n) => n + 1);
  };

  const handleLocalExpire = () => {
    setLocallyExpired(true);
    void fetchStateRef.current();
  };

  return {
    lang,
    t,
    handleLangChange,
    payMode,
    setPayMode,
    state,
    error,
    copied,
    copyText,
    walletBusy,
    walletTxHash,
    walletErr,
    connMode,
    selectingChannel,
    optimisticChannel,
    deadlineMs,
    locallyExpired,
    lastUsedChannel,
    hasEVMWallet,
    hasTronWallet,
    selectChannel,
    payWithWallet,
    retryConnection,
    handleLocalExpire,
  };
}
