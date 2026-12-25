import { useEffect, useMemo, useRef, useState } from 'react';
import { ToastMessage, safeFetchJSON } from '../lib/ui';
import { copyToClipboard } from '../lib/utils';
import { readPageFromURL } from './helpers';
import { ADMIN_I18N } from './i18n';
import type { CatalogChain, ChainConfigItem, ChainConfigToken, Lang, ModalKind, NavPage, ScannerHealth } from './types';

export type ConfirmState = {
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
};

type ResourceKey = 'health' | 'catalog' | 'chains' | 'settings' | 'projects' | 'wallets' | 'orphans' | 'webhooks' | 'orders';

export function parseRPCList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOverridesText(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/[\n,]+/)) {
    const trimmed = line.trim();
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const code = trimmed.slice(0, idx).trim().toUpperCase();
      const val = trimmed.slice(idx + 1).trim();
      if (code && val) out[code] = val;
    }
  }
  return out;
}

export function scannerLagLimit(chain: string): number {
  return chain.toLowerCase() === 'base' ? 250 : 50;
}

export function useAdminController(demoMode: boolean) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem('usdhook_admin_lang');
    if (saved === 'en' || saved === 'zh') return saved;
    return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  });
  const t = ADMIN_I18N[lang];
  const toggleLang = () => {
    const next: Lang = lang === 'zh' ? 'en' : 'zh';
    setLang(next);
    localStorage.setItem('usdhook_admin_lang', next);
  };

  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState('');
  const [authed, setAuthed] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [usingExampleKey, setUsingExampleKey] = useState(false);
  const [page, setPageState] = useState<NavPage>(readPageFromURL);
  const [modal, setModal] = useState<ModalKind>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardLoaded, setDashboardLoaded] = useState(false);

  // Auth form
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
  const [authErr, setAuthErr] = useState('');

  // UX states
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [inspectedOrder, setInspectedOrder] = useState<any | null>(null);
  const [inspectedWebhook, setInspectedWebhook] = useState<any | null>(null);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [selectedRowIdx, setSelectedRowIdx] = useState(-1);
  const [expandedChains, setExpandedChains] = useState<Record<string, boolean>>({});
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(
    () => localStorage.getItem('usdhook_onboarding_dismissed') === '1'
  );
  const [secretTab, setSecretTab] = useState<'raw' | 'env' | 'easypay'>('raw');
  const orderSearchRef = useRef<HTMLInputElement>(null);
  const pendingUndoRef = useRef<{ timer: number; commit: (keepalive?: boolean) => void; undo: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Domain data
  const [scanners, setScanners] = useState<ScannerHealth[]>([]);
  const [chainCatalog, setChainCatalog] = useState<CatalogChain[]>([]);
  const [chainConfigs, setChainConfigs] = useState<ChainConfigItem[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [orderQuery, setOrderQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [orderStatus, setOrderStatus] = useState(() => new URLSearchParams(window.location.search).get('status') || 'all');
  const [orderProjectId, setOrderProjectId] = useState(() => new URLSearchParams(window.location.search).get('project_id') || '');
  const [orderOffset, setOrderOffset] = useState(0);
  const orderLimit = 20;
  const [orphans, setOrphans] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);

  // Modal forms
  const [projName, setProjName] = useState('');
  const [webhookURL, setWebhookURL] = useState('');
  const [easyPayEnabled, setEasyPayEnabled] = useState(false);
  const [createdSecrets, setCreatedSecrets] = useState<any>(null);

  const [editProjID, setEditProjID] = useState('');
  const [editProjName, setEditProjName] = useState('');
  const [editProjWebhook, setEditProjWebhook] = useState('');
  const [editProjTTL, setEditProjTTL] = useState('1800');
  const [editProjGrace, setEditProjGrace] = useState('1800');

  const [walletProjID, setWalletProjID] = useState('');
  const [walletChain, setWalletChain] = useState('tron');
  const [walletAsset, setWalletAsset] = useState('USDT');
  const [walletAddr, setWalletAddr] = useState('');

  const [testProjID, setTestProjID] = useState('');
  const [testAmount, setTestAmount] = useState('19.90');
  const [testChain, setTestChain] = useState('');
  const [testAsset, setTestAsset] = useState('USDT');
  const [testCheckoutURL, setTestCheckoutURL] = useState('');

  // Chain / Token modals
  const [editChain, setEditChain] = useState<ChainConfigItem | null>(null);
  const [editChainRPCs, setEditChainRPCs] = useState('');
  const [editChainAPIKey, setEditChainAPIKey] = useState('');
  const [editChainConfs, setEditChainConfs] = useState('15');
  const [editChainLookback, setEditChainLookback] = useState('20');
  const [editChainMaxRange, setEditChainMaxRange] = useState('200');
  const [editChainEnabled, setEditChainEnabled] = useState(true);
  const [rpcTestResult, setRpcTestResult] = useState<{ ok: boolean; latest_block?: number; latency_ms?: number; error?: string } | null>(null);
  const [rpcTesting, setRpcTesting] = useState(false);

  const [addTokenChain, setAddTokenChain] = useState<ChainConfigItem | null>(null);
  const [newTokSymbol, setNewTokSymbol] = useState('');
  const [newTokContract, setNewTokContract] = useState('');
  const [newTokDecimals, setNewTokDecimals] = useState('6');
  const [newTokAliases, setNewTokAliases] = useState('');
  const [newTokEnabled, setNewTokEnabled] = useState(true);
  const [probingToken, setProbingToken] = useState(false);

  const [newChainID, setNewChainID] = useState('');
  const [newChainName, setNewChainName] = useState('');
  const [newChainEVMID, setNewChainEVMID] = useState('');
  const [newChainStd, setNewChainStd] = useState('ERC-20');
  const [newChainRPCs, setNewChainRPCs] = useState('');
  const [newChainTxExp, setNewChainTxExp] = useState('');
  const [newChainTokExp, setNewChainTokExp] = useState('');
  const [newChainConfs, setNewChainConfs] = useState('20');
  const [newChainEnabled, setNewChainEnabled] = useState(true);

  const [bindOrderIDs, setBindOrderIDs] = useState<Record<string, string>>({});

  // Settings
  const [rateMarkupBps, setRateMarkupBps] = useState('0');
  const [rateOverridesText, setRateOverridesText] = useState('');
  const [tgEnabled, setTgEnabled] = useState(false);
  const [tgBotToken, setTgBotToken] = useState('');
  const [tgChatID, setTgChatID] = useState('');
  const [hasTgToken, setHasTgToken] = useState(false);
  const [scannerIntervalSec, setScannerIntervalSec] = useState('4');
  const [scannerIdleIntervalSec, setScannerIdleIntervalSec] = useState('15');
  const [previewFiat, setPreviewFiat] = useState('CNY');
  const [previewAmount, setPreviewAmount] = useState('100');
  const [ratePreview, setRatePreview] = useState<{
    fiat_currency: string;
    fiat_amount: string;
    fiat_per_usd: string;
    estimated_usd: string;
  } | null>(null);
  const [tgTesting, setTgTesting] = useState(false);

  // Security
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [disableTotpPass, setDisableTotpPass] = useState('');

  const setPage = (next: NavPage) => {
    setPageState(next);
    setSelectedRowIdx(-1);
    const url = new URL(window.location.href);
    if (next === 'overview') url.searchParams.delete('tab');
    else url.searchParams.set('tab', next);
    if (next !== 'orders') {
      url.searchParams.delete('q');
      url.searchParams.delete('status');
      url.searchParams.delete('project_id');
    }
    window.history.pushState({ tab: next }, '', url.toString());
  };

  const syncOrderIdToURL = (orderId: string | null) => {
    const url = new URL(window.location.href);
    if (orderId) url.searchParams.set('order_id', orderId);
    else url.searchParams.delete('order_id');
    window.history.replaceState(null, '', url.toString());
  };

  const openOrderDrawer = (o: any) => {
    setInspectedOrder(o);
    syncOrderIdToURL(o?.ID || null);
  };

  const closeOrderDrawer = () => {
    setInspectedOrder(null);
    syncOrderIdToURL(null);
  };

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
  }: {
    text: string;
    applyOptimistic: () => void;
    rollback: () => void;
    commit: (keepalive?: boolean) => Promise<void>;
    durationMs?: number;
  }) => {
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
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const copyVal = (key: string, val: string) => {
    void copyToClipboard(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1500);
  };

  const fetchOrders = async (q = orderQuery, st = orderStatus, off = orderOffset, projId = orderProjectId) => {
    const params = new URLSearchParams({ limit: String(orderLimit), offset: String(off) });
    if (st && st !== 'all') params.set('status', st);
    if (q.trim()) params.set('q', q.trim());
    if (projId) params.set('project_id', projId);
    if (window.location.search.includes('tab=orders')) {
      const url = new URL(window.location.href);
      if (q.trim()) url.searchParams.set('q', q.trim());
      else url.searchParams.delete('q');
      if (st && st !== 'all') url.searchParams.set('status', st);
      else url.searchParams.delete('status');
      if (projId) url.searchParams.set('project_id', projId);
      else url.searchParams.delete('project_id');
      window.history.replaceState(null, '', url.toString());
    }
    const ordRes = await safeFetchJSON(`/admin/api/orders?${params.toString()}`);
    if (ordRes.ok) {
      setOrders(ordRes.data.items || []);
      setOrdersTotal(ordRes.data.total ?? (ordRes.data.items || []).length);
    }
  };

  useEffect(() => {
    const onPop = () => {
      const nextPage = readPageFromURL();
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get('q') || '';
      const st = sp.get('status') || 'all';
      const projId = sp.get('project_id') || '';
      setPageState(nextPage);
      setOrderQuery(q);
      setOrderStatus(st);
      setOrderProjectId(projId);
      if (!sp.get('order_id')) setInspectedOrder(null);
      if (nextPage === 'orders') void fetchOrders(q, st, 0, projId);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshResources = async (targets: ResourceKey[]) => {
    const jobs: Promise<void>[] = [];
    for (const k of targets) {
      switch (k) {
        case 'health':
          jobs.push(safeFetchJSON('/admin/api/health/scanners').then((r) => { if (r.ok) setScanners(r.data.items || []); }));
          break;
        case 'catalog':
          jobs.push(safeFetchJSON('/admin/api/catalog/chains').then((r) => { if (r.ok) setChainCatalog(r.data.items || []); }));
          break;
        case 'chains':
          jobs.push(safeFetchJSON('/admin/api/chains').then((r) => { if (r.ok) setChainConfigs(r.data.items || []); }));
          break;
        case 'settings':
          jobs.push(safeFetchJSON('/admin/api/settings').then((r) => {
            if (!r.ok) return;
            setRateMarkupBps(String(r.data.rate_markup_bps ?? 0));
            const ov = r.data.rate_fixed_overrides || {};
            setRateOverridesText(Object.entries(ov).sort(([a], [b]) => a.localeCompare(b)).map(([ck, v]) => `${ck}=${v}`).join('\n'));
            setTgEnabled(Boolean(r.data.telegram_enabled));
            setTgChatID(r.data.telegram_chat_id || '');
            setHasTgToken(Boolean(r.data.has_telegram_token));
            setScannerIntervalSec(String(r.data.scanner_interval_seconds ?? 4));
            setScannerIdleIntervalSec(String(r.data.scanner_idle_interval_seconds ?? 15));
          }));
          break;
        case 'projects':
          jobs.push(safeFetchJSON('/admin/api/projects').then((r) => {
            if (!r.ok) return;
            const items = r.data.items || [];
            setProjects(items);
            if (items.length > 0) {
              setWalletProjID((prev) => prev || items[0].ID);
              setTestProjID((prev) => prev || items[0].ID);
            }
          }));
          break;
        case 'wallets':
          jobs.push(safeFetchJSON('/admin/api/wallets').then((r) => { if (r.ok) setWallets(r.data.items || []); }));
          break;
        case 'orphans':
          jobs.push(safeFetchJSON('/admin/api/transactions/unmatched').then((r) => { if (r.ok) setOrphans(r.data.items || []); }));
          break;
        case 'webhooks':
          jobs.push(safeFetchJSON('/admin/api/webhooks').then((r) => { if (r.ok) setWebhooks(r.data.items || []); }));
          break;
        case 'orders':
          jobs.push(fetchOrders());
          break;
      }
    }
    await Promise.all(jobs);
  };

  const loadDashboard = async () => {
    setRefreshing(true);
    try {
      const [st, me] = await Promise.all([safeFetchJSON('/admin/api/status'), safeFetchJSON('/admin/api/me')]);
      if (st.ok) setInitialized(Boolean(st.data.initialized));
      if (!me.ok) {
        setAuthed(false);
        return;
      }
      setCsrf(me.data.csrf_token || '');
      setTotpEnabled(Boolean(me.data.totp_enabled));
      setUsingExampleKey(Boolean(me.data.using_example_key));
      setAuthed(true);
      await refreshResources(['health', 'catalog', 'chains', 'settings', 'projects', 'wallets', 'orphans', 'webhooks', 'orders']);
      setDashboardLoaded(true);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const selectedWalletChainMeta = useMemo(
    () => chainCatalog.find((c) => c.id === walletChain) || chainCatalog[0] || null,
    [chainCatalog, walletChain]
  );
  const selectedWalletTokenMeta = useMemo(
    () => selectedWalletChainMeta?.tokens.find((tk) => tk.symbol === walletAsset) || selectedWalletChainMeta?.tokens[0] || null,
    [selectedWalletChainMeta, walletAsset]
  );
  const selectedTestChainMeta = useMemo(
    () => chainCatalog.find((c) => c.id === testChain) || null,
    [chainCatalog, testChain]
  );

  const handleWalletChainChange = (nextChain: string) => {
    setWalletChain(nextChain);
    const meta = chainCatalog.find((c) => c.id === nextChain);
    if (meta && meta.tokens.length > 0 && !meta.tokens.some((tk) => tk.symbol === walletAsset)) {
      setWalletAsset(meta.tokens[0].symbol);
    }
  };

  const handleTestChainChange = (nextChain: string) => {
    setTestChain(nextChain);
    const meta = chainCatalog.find((c) => c.id === nextChain);
    if (meta && meta.tokens.length > 0 && !meta.tokens.some((tk) => tk.symbol === testAsset)) {
      setTestAsset(meta.tokens[0].symbol);
    }
  };

  const kpis = useMemo(() => {
    let paidCount = 0;
    let paidVolume = 0;
    for (const o of orders) {
      if (o.Status === 'paid' || o.Status === 'overpaid') {
        paidCount++;
        const n = parseFloat(o.PaidAmount || o.ExpectedAmount || '0');
        if (!Number.isNaN(n)) paidVolume += n;
      }
    }
    return { paidCount, paidVolume, enabledWallets: wallets.filter((w) => w.IsEnabled).length };
  }, [orders, wallets]);

  const doAuth = async (endpoint: '/admin/api/login' | '/admin/api/setup') => {
    setAuthErr('');
    const payload: any = { username, password };
    if (endpoint === '/admin/api/login' && totpCode.trim()) payload.totp_code = totpCode.trim();
    const res = await safeFetchJSON(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      if (res.data.totp_required) setTotpRequired(true);
      setAuthErr(res.data.error || t.loginFailed);
      return;
    }
    if (endpoint === '/admin/api/setup') {
      setInitialized(true);
      await doAuth('/admin/api/login');
      return;
    }
    setPassword('');
    setTotpCode('');
    setTotpRequired(false);
    await loadDashboard();
  };

  const doDemoLogin = async () => {
    setAuthErr('');
    const res = await safeFetchJSON('/api/demo/admin-login', { method: 'POST' });
    if (!res.ok) {
      setAuthErr(res.data.error || 'Demo login failed');
      return;
    }
    await loadDashboard();
  };

  const logout = async () => {
    await safeFetchJSON('/admin/api/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } });
    setAuthed(false);
    setDashboardLoaded(false);
  };

  const apiMutate = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: any,
    errFallback = 'Request failed',
    keepalive = false
  ): Promise<any | null> => {
    const headers: Record<string, string> = { 'X-CSRF-Token': csrf };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await safeFetchJSON(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      keepalive,
    });
    if (!res.ok) {
      if (!keepalive) showToast('error', res.data.error || errFallback);
      return null;
    }
    return res.data;
  };

  const createProject = async () => {
    const data = await apiMutate(
      '/admin/api/projects',
      'POST',
      { name: projName, webhook_url: webhookURL, easypay_enabled: easyPayEnabled },
      'Failed to create project'
    );
    if (!data) return;
    setCreatedSecrets(data);
    setProjName('');
    setWebhookURL('');
    setEasyPayEnabled(false);
    setModal('show_secrets');
    showToast('success', `${data.name} created`);
    await refreshResources(['projects']);
  };

  const openEditProject = (p: any) => {
    setEditProjID(p.ID);
    setEditProjName(p.Name || '');
    setEditProjWebhook(p.WebhookURL || '');
    setEditProjTTL(String(p.OrderTTLSeconds || 1800));
    setEditProjGrace(String(p.GracePeriodSeconds ?? 1800));
    setModal('edit_project');
  };

  const saveEditProject = async () => {
    const data = await apiMutate(
      `/admin/api/projects/${editProjID}`,
      'PATCH',
      {
        name: editProjName,
        webhook_url: editProjWebhook,
        order_ttl_seconds: parseInt(editProjTTL, 10),
        grace_period_seconds: parseInt(editProjGrace, 10),
      },
      'Update failed'
    );
    if (!data) return;
    setModal(null);
    showToast('success', t.toastProjectUpdated);
    await refreshResources(['projects']);
  };

  const rotateProjectSecrets = (p: any) => {
    setConfirmState({
      title: t.confirmRotateTitle.replace('{name}', p.Name),
      description: t.confirmRotateDesc,
      consequences: [t.confirmRotateCons1, t.confirmRotateCons2],
      confirmLabel: t.confirmRotateBtn,
      danger: true,
      onConfirm: async () => {
        const data = await apiMutate(`/admin/api/projects/${p.ID}/rotate-secrets`, 'POST', undefined, 'Rotate failed');
        if (!data) return;
        setSecretTab('raw');
        setCreatedSecrets(data);
        setModal('show_secrets');
        showToast('success', t.toastSecretsRotated);
        await refreshResources(['projects']);
      },
    });
  };

  const toggleProjectEasyPay = async (p: any) => {
    const nextVal = !p.EasyPayEnabled;
    const prev = projects;
    setPending(`ep-${p.ID}`, true);
    setProjects((list) => list.map((item) => (item.ID === p.ID ? { ...item, EasyPayEnabled: nextVal } : item)));
    try {
      const data = await apiMutate(`/admin/api/projects/${p.ID}`, 'PATCH', { easypay_enabled: nextVal }, 'Update failed');
      if (!data) {
        setProjects(prev);
        return;
      }
      if (data.easypay_secret) {
        setSecretTab('easypay');
        setCreatedSecrets({ name: p.Name, api_key: p.APIKey, easypay_secret: data.easypay_secret });
        setModal('show_secrets');
      }
      showToast('success', `${p.Name} EasyPay ${nextVal ? 'ON' : 'OFF'}`);
      await refreshResources(['projects']);
    } finally {
      setPending(`ep-${p.ID}`, false);
    }
  };

  const addWalletsBatch = async (targets: { chain: string; asset: string }[]) => {
    if (!walletProjID) return showToast('error', t.toastSelectProject);
    const addr = walletAddr.trim();
    if (!addr || targets.length === 0) return;

    const existingKeys = new Set<string>();
    for (const w of wallets) {
      const wa = String(w.Address || '');
      const sameAddr = addr.startsWith('0x') ? wa.toLowerCase() === addr.toLowerCase() : wa === addr;
      if (sameAddr) existingKeys.add(`${w.Chain}:${w.Asset}`);
    }

    let created = 0;
    let skipped = 0;
    for (const tg of targets) {
      if (existingKeys.has(`${tg.chain}:${tg.asset}`)) {
        skipped++;
        continue;
      }
      const data = await apiMutate(
        `/admin/api/projects/${walletProjID}/wallets`,
        'POST',
        { chain: tg.chain, asset: tg.asset, address: addr },
        `Failed to add ${tg.chain.toUpperCase()} / ${tg.asset}`
      );
      if (data) {
        created++;
        existingKeys.add(`${tg.chain}:${tg.asset}`);
      }
    }
    if (created > 0 || skipped > 0) {
      setWalletAddr('');
      setModal(null);
      const msg = skipped > 0
        ? `Added ${created}, skipped ${skipped} existing`
        : targets.length === 1
          ? `${targets[0].chain.toUpperCase()} / ${targets[0].asset} added`
          : `Added ${created} wallet channels`;
      showToast('success', msg);
      await refreshResources(['wallets']);
    }
  };

  const toggleWallet = async (w: any) => {
    const nextVal = !w.IsEnabled;
    const prev = wallets;
    setPending(`w-${w.ID}`, true);
    setWallets((list) => list.map((item) => (item.ID === w.ID ? { ...item, IsEnabled: nextVal } : item)));
    try {
      if (!(await apiMutate(`/admin/api/wallets/${w.ID}`, 'PATCH', { is_enabled: nextVal }, 'Failed'))) {
        setWallets(prev);
        return;
      }
      showToast('success', nextVal ? t.toastWalletEnabled : t.toastWalletDisabled);
      void refreshResources(['wallets']);
    } finally {
      setPending(`w-${w.ID}`, false);
    }
  };

  const deleteWallet = (w: any) => {
    const snapshot = wallets;
    scheduleUndoable({
      text: t.toastWalletRemoved.replace('{chain}', w.Chain.toUpperCase()).replace('{asset}', w.Asset),
      applyOptimistic: () => setWallets((list) => list.filter((item) => item.ID !== w.ID)),
      rollback: () => setWallets(snapshot),
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/wallets/${w.ID}`, 'DELETE', undefined, 'Delete failed', keepalive))) {
          setWallets(snapshot);
          return;
        }
        if (!keepalive) void refreshResources(['wallets']);
      },
    });
  };

  const createTestOrder = async () => {
    if (!testProjID) return showToast('error', t.toastSelectProject);
    const data = await apiMutate(
      '/admin/api/orders/test',
      'POST',
      { project_id: testProjID, fiat_currency: 'USD', fiat_amount: testAmount, chain: testChain, asset: testChain ? testAsset : '' },
      'Failed to create test order'
    );
    if (!data) return;
    setTestCheckoutURL(`/checkout/${data.checkout_token}`);
    showToast('success', `${data.order_id} created`);
    await refreshResources(['orders']);
  };

  const cancelOrder = (o: any) => {
    const snapshot = orders;
    const prevInspected = inspectedOrder;
    scheduleUndoable({
      text: t.toastOrderCancelled.replace('{id}', o.ID),
      applyOptimistic: () => {
        setOrders((list) => list.map((item) => (item.ID === o.ID ? { ...item, Status: 'cancelled' } : item)));
        if (inspectedOrder?.ID === o.ID) setInspectedOrder({ ...inspectedOrder, Status: 'cancelled' });
      },
      rollback: () => {
        setOrders(snapshot);
        if (prevInspected?.ID === o.ID) setInspectedOrder(prevInspected);
      },
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/orders/${o.ID}/cancel`, 'POST', undefined, 'Cancel failed', keepalive))) {
          setOrders(snapshot);
          if (prevInspected?.ID === o.ID) setInspectedOrder(prevInspected);
          return;
        }
        if (!keepalive) void fetchOrders();
      },
    });
  };

  const markOrderPaid = (o: any) => {
    const proj = projects.find((p) => p.ID === o.ProjectID);
    setConfirmState({
      title: t.confirmMarkPaidTitle,
      description: t.confirmMarkPaidDesc
        .replace('{id}', o.ID)
        .replace('{amount}', o.FiatAmount)
        .replace('{currency}', o.FiatCurrency),
      consequences: [
        t.confirmMarkPaidCons1.replace(
          '{url}',
          proj?.WebhookURL ? `${t.confirmMarkPaidUrlPrefix}${proj.WebhookURL}` : ''
        ),
        t.confirmMarkPaidCons2,
      ],
      confirmLabel: t.confirmMarkPaidBtn,
      danger: false,
      onConfirm: async () => {
        setPending(`paid-${o.ID}`, true);
        try {
          if (!(await apiMutate(`/admin/api/orders/${o.ID}/mark-paid`, 'POST', undefined, 'Action failed'))) return;
          setOrders((list) => list.map((item) => (item.ID === o.ID ? { ...item, Status: 'paid' } : item)));
          if (inspectedOrder?.ID === o.ID) setInspectedOrder({ ...inspectedOrder, Status: 'paid' });
          showToast('success', `${o.ID} marked paid`);
          await refreshResources(['orders', 'webhooks']);
        } finally {
          setPending(`paid-${o.ID}`, false);
        }
      },
    });
  };

  const bindOrphan = async (txID: string) => {
    const orderID = bindOrderIDs[txID];
    if (!orderID) return showToast('error', t.toastOrderIdRequired);
    setPending(`bind-${txID}`, true);
    try {
      if (!(await apiMutate(`/admin/api/transactions/${txID}/bind`, 'POST', { order_id: orderID }, 'Bind failed'))) return;
      showToast('success', `Bound to ${orderID}`);
      await refreshResources(['orphans', 'orders', 'webhooks']);
    } finally {
      setPending(`bind-${txID}`, false);
    }
  };

  const resendWebhook = async (whID: string) => {
    const prev = webhooks;
    setPending(`wh-${whID}`, true);
    setWebhooks((list) => list.map((w) => (w.ID === whID ? { ...w, Status: 'delivering' } : w)));
    try {
      if (!(await apiMutate(`/admin/api/webhooks/${whID}/resend`, 'POST', undefined, 'Resend failed'))) {
        setWebhooks(prev);
        return;
      }
      showToast('success', t.toastWebhookRequeued.replace('{id}', whID));
      void refreshResources(['webhooks']);
    } finally {
      setPending(`wh-${whID}`, false);
    }
  };

  const changePassword = async () => {
    const data = await apiMutate(
      '/admin/api/security/password',
      'POST',
      { current_password: curPass, new_password: newPass },
      'Failed to update password'
    );
    if (!data) return;
    if (data.csrf_token) setCsrf(data.csrf_token);
    setCurPass('');
    setNewPass('');
    showToast('success', t.toastPasswordUpdated);
  };

  const startTOTPSetup = async () => {
    const data = await apiMutate('/admin/api/security/totp/setup', 'POST', undefined, 'Failed to setup TOTP');
    if (data) setTotpSetup(data);
  };

  const enableTOTP = async () => {
    if (!(await apiMutate('/admin/api/security/totp/enable', 'POST', { code: totpVerifyCode }, 'Invalid 2FA code'))) return;
    setTotpEnabled(true);
    setTotpSetup(null);
    setTotpVerifyCode('');
    showToast('success', t.toastTotpEnabled);
  };

  const disableTOTP = async () => {
    const data = await apiMutate('/admin/api/security/totp/disable', 'POST', { password: disableTotpPass }, 'Failed to disable 2FA');
    if (!data) return;
    if (data.csrf_token) setCsrf(data.csrf_token);
    setTotpEnabled(false);
    setDisableTotpPass('');
    showToast('success', t.toastTotpDisabled);
  };

  const openEditChain = (c: ChainConfigItem) => {
    setEditChain(c);
    setEditChainRPCs((c.rpc_urls || []).join('\n'));
    setEditChainAPIKey('');
    setEditChainConfs(String(c.required_confirmations || 15));
    setEditChainLookback(String(c.reorg_lookback_blocks || 20));
    setEditChainMaxRange(String(c.max_scan_block_range || 200));
    setEditChainEnabled(c.is_enabled);
    setRpcTestResult(null);
    setModal('edit_chain');
  };

  const saveEditChain = async () => {
    if (!editChain) return;
    const payload: any = {
      is_enabled: editChainEnabled,
      rpc_urls: parseRPCList(editChainRPCs),
      rpc_urls_set: true,
      required_confirmations: parseInt(editChainConfs, 10),
      reorg_lookback_blocks: parseInt(editChainLookback, 10),
      max_scan_block_range: parseInt(editChainMaxRange, 10),
    };
    if (editChainAPIKey.trim() !== '') payload.api_key = editChainAPIKey.trim();
    if (!(await apiMutate(`/admin/api/chains/${editChain.chain_id}`, 'PATCH', payload, 'Failed to update chain'))) return;
    setModal(null);
    showToast('success', t.toastChainUpdated.replace('{name}', editChain.name));
    await refreshResources(['chains', 'catalog', 'health']);
  };

  const toggleChainEnabled = async (c: ChainConfigItem) => {
    const next = !c.is_enabled;
    if (next && (!c.rpc_urls || c.rpc_urls.length === 0)) {
      openEditChain({ ...c, is_enabled: true });
      showToast('error', t.toastChainNeedRpc);
      return;
    }
    const snapshot = chainConfigs;
    if (!next) {
      scheduleUndoable({
        text: t.toastChainDisabled.replace('{name}', c.name),
        applyOptimistic: () =>
          setChainConfigs((list) =>
            list.map((item) => (item.chain_id === c.chain_id ? { ...item, is_enabled: false, scanner_active: false } : item))
          ),
        rollback: () => setChainConfigs(snapshot),
        commit: async (keepalive) => {
          if (!(await apiMutate(`/admin/api/chains/${c.chain_id}`, 'PATCH', { is_enabled: false }, 'Update failed', keepalive))) {
            setChainConfigs(snapshot);
            return;
          }
          if (!keepalive) void refreshResources(['chains', 'catalog', 'health']);
        },
      });
      return;
    }
    setPending(`ch-${c.chain_id}`, true);
    setChainConfigs((list) =>
      list.map((item) => (item.chain_id === c.chain_id ? { ...item, is_enabled: true, scanner_active: true } : item))
    );
    try {
      if (!(await apiMutate(`/admin/api/chains/${c.chain_id}`, 'PATCH', { is_enabled: true }, 'Update failed'))) {
        setChainConfigs(snapshot);
        return;
      }
      showToast('success', t.toastChainEnabled.replace('{name}', c.name));
      void refreshResources(['chains', 'catalog', 'health']);
    } finally {
      setPending(`ch-${c.chain_id}`, false);
    }
  };

  const runTestChainRPC = async (chainID: string, customRPCs?: string[], customAPIKey?: string) => {
    setRpcTesting(true);
    setPending(`rpc-${chainID}`, true);
    setRpcTestResult(null);
    try {
      const body: any = {};
      if (customRPCs && customRPCs.length > 0) body.rpc_urls = customRPCs;
      if (customAPIKey && customAPIKey.trim() !== '') body.api_key = customAPIKey.trim();
      const res = await safeFetchJSON(`/admin/api/chains/${chainID}/test-rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errText = res.data.error || 'RPC test failed';
        setRpcTestResult({ ok: false, error: errText });
        showToast('error', errText);
        return;
      }
      setRpcTestResult(res.data);
      if (res.data.ok) {
        showToast(
          'success',
          t.toastRpcOk
            .replace('{block}', String(res.data.latest_block))
            .replace('{ms}', String(res.data.latency_ms))
        );
      } else {
        showToast('error', res.data.error || 'RPC unreachable');
      }
    } finally {
      setRpcTesting(false);
      setPending(`rpc-${chainID}`, false);
    }
  };

  const openAddToken = (c: ChainConfigItem) => {
    setAddTokenChain(c);
    setNewTokSymbol('');
    setNewTokContract('');
    setNewTokDecimals(c.chain_id === 'bsc' ? '18' : '6');
    setNewTokAliases('');
    setNewTokEnabled(true);
    setModal('add_token');
  };

  const probeNewToken = async () => {
    if (!addTokenChain || !newTokContract.trim()) {
      return showToast('error', t.toastContractRequired);
    }
    setProbingToken(true);
    try {
      const data = await apiMutate(
        `/admin/api/chains/${addTokenChain.chain_id}/probe-token`,
        'POST',
        { contract_address: newTokContract.trim() },
        'Probe failed'
      );
      if (!data) return;
      if (data.symbol) setNewTokSymbol(data.symbol);
      if (data.decimals) setNewTokDecimals(String(data.decimals));
      showToast(
        'success',
        t.toastTokenDetected
          .replace('{symbol}', String(data.symbol))
          .replace('{decimals}', String(data.decimals))
      );
    } finally {
      setProbingToken(false);
    }
  };

  const createCustomChain = async () => {
    const data = await apiMutate(
      '/admin/api/chains',
      'POST',
      {
        chain_id: newChainID.trim().toLowerCase(),
        name: newChainName.trim(),
        evm_chain_id: parseInt(newChainEVMID, 10),
        token_standard: newChainStd.trim() || 'ERC-20',
        rpc_urls: parseRPCList(newChainRPCs),
        explorer_tx_base_url: newChainTxExp.trim(),
        explorer_token_base_url: newChainTokExp.trim(),
        required_confirmations: parseInt(newChainConfs, 10) || 20,
        is_enabled: newChainEnabled,
      },
      'Failed to add chain'
    );
    if (!data) return;
    setNewChainID('');
    setNewChainName('');
    setNewChainEVMID('');
    setNewChainRPCs('');
    setNewChainTxExp('');
    setNewChainTokExp('');
    setModal(null);
    showToast('success', t.toastChainAdded.replace('{name}', data.name));
    await refreshResources(['chains', 'catalog', 'health']);
  };

  const createToken = async () => {
    if (!addTokenChain) return;
    const aliases = newTokAliases.split(',').map((s) => s.trim()).filter(Boolean);
    const data = await apiMutate(
      `/admin/api/chains/${addTokenChain.chain_id}/tokens`,
      'POST',
      { symbol: newTokSymbol, contract_address: newTokContract, decimals: parseInt(newTokDecimals, 10), aliases, is_enabled: newTokEnabled },
      'Failed to add token'
    );
    if (!data) return;
    setModal(null);
    showToast('success', t.toastTokenAdded.replace('{symbol}', newTokSymbol.toUpperCase()));
    await refreshResources(['chains', 'catalog']);
  };

  const toggleTokenEnabled = async (tk: ChainConfigToken) => {
    const nextVal = !tk.is_enabled;
    const snapshot = chainConfigs;
    setPending(`tk-${tk.id}`, true);
    setChainConfigs((list) =>
      list.map((ch) =>
        ch.chain_id === tk.chain_id
          ? { ...ch, tokens: ch.tokens.map((item) => (item.id === tk.id ? { ...item, is_enabled: nextVal } : item)) }
          : ch
      )
    );
    try {
      if (!(await apiMutate(`/admin/api/tokens/${tk.id}`, 'PATCH', { is_enabled: nextVal }, 'Update failed'))) {
        setChainConfigs(snapshot);
        return;
      }
      showToast('success', (nextVal ? t.toastTokenEnabled : t.toastTokenDisabled).replace('{symbol}', tk.symbol));
      void refreshResources(['chains', 'catalog']);
    } finally {
      setPending(`tk-${tk.id}`, false);
    }
  };

  const deleteToken = (tk: ChainConfigToken) => {
    const snapshot = chainConfigs;
    scheduleUndoable({
      text: t.toastTokenDeleted.replace('{chain}', tk.chain_id.toUpperCase()).replace('{symbol}', tk.symbol),
      applyOptimistic: () =>
        setChainConfigs((list) =>
          list.map((ch) =>
            ch.chain_id === tk.chain_id ? { ...ch, tokens: ch.tokens.filter((item) => item.id !== tk.id) } : ch
          )
        ),
      rollback: () => setChainConfigs(snapshot),
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/tokens/${tk.id}`, 'DELETE', undefined, 'Delete failed', keepalive))) {
          setChainConfigs(snapshot);
          return;
        }
        if (!keepalive) void refreshResources(['chains', 'catalog']);
      },
    });
  };

  const saveRateSettings = async () => {
    const bps = parseInt(rateMarkupBps, 10);
    if (Number.isNaN(bps) || bps < -5000 || bps > 5000) {
      return showToast('error', t.toastMarkupRange);
    }
    if (!(await apiMutate('/admin/api/settings', 'PATCH', { rate_markup_bps: bps, rate_fixed_overrides: parseOverridesText(rateOverridesText), overrides_set: true }, 'Failed to save rate settings'))) return;
    showToast('success', t.toastFxSaved);
    await refreshResources(['settings']);
  };

  const runRatePreview = async () => {
    const data = await apiMutate('/admin/api/settings/rate-preview', 'POST', { fiat_currency: previewFiat, fiat_amount: previewAmount }, 'Rate preview failed');
    if (data) setRatePreview(data);
  };

  const saveTelegramSettings = async () => {
    const payload: any = { telegram_enabled: tgEnabled, telegram_chat_id: tgChatID };
    if (tgBotToken.trim() !== '') payload.telegram_bot_token = tgBotToken.trim();
    if (!(await apiMutate('/admin/api/settings', 'PATCH', payload, 'Failed to save Telegram settings'))) return;
    setTgBotToken('');
    showToast('success', t.toastTgSaved);
    await refreshResources(['settings']);
  };

  const sendTestTelegram = async () => {
    setTgTesting(true);
    try {
      const payload: any = {};
      if (tgBotToken.trim() !== '') payload.telegram_bot_token = tgBotToken.trim();
      if (tgChatID.trim() !== '') payload.telegram_chat_id = tgChatID.trim();
      const data = await apiMutate('/admin/api/settings/test-telegram', 'POST', payload, 'Telegram test failed');
      if (!data) return;
      if (!data.ok) {
        showToast('error', data.error || 'Telegram test failed');
        return;
      }
      showToast('success', t.toastTgTestSent);
    } finally {
      setTgTesting(false);
    }
  };

  const saveScannerSettings = async () => {
    const active = parseInt(scannerIntervalSec, 10);
    const idle = parseInt(scannerIdleIntervalSec, 10);
    if (Number.isNaN(active) || active < 1 || active > 60) {
      return showToast('error', t.toastScanActiveRange);
    }
    if (Number.isNaN(idle) || idle < 1 || idle > 300) {
      return showToast('error', t.toastScanIdleRange);
    }
    const effectiveIdle = Math.max(idle, active);
    if (effectiveIdle !== idle) setScannerIdleIntervalSec(String(effectiveIdle));
    if (!(await apiMutate('/admin/api/settings', 'PATCH', { scanner_interval_seconds: active, scanner_idle_interval_seconds: effectiveIdle }, 'Failed to save scanner settings'))) return;
    showToast('success', t.toastScanSaved);
    await refreshResources(['settings']);
  };

  const projectNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projects) m.set(p.ID, p.Name);
    return m;
  }, [projects]);
  const projectNameById = (id: string) => projectNameMap.get(id) || id;

  const pageMeta: Record<NavPage, { title: string; cta?: { label: string; onClick: () => void } }> = {
    overview: { title: t.titleOverview, cta: { label: t.ctaTestCheckout, onClick: () => { setTestCheckoutURL(''); setModal('create_test_order'); } } },
    projects: { title: t.titleProjects, cta: { label: t.ctaNewProject, onClick: () => setModal('create_project') } },
    wallets: { title: t.titleWallets, cta: { label: t.ctaAddWallet, onClick: () => setModal('add_wallet') } },
    chains: { title: t.titleChains, cta: { label: t.ctaAddChain, onClick: () => setModal('add_chain') } },
    orders: { title: t.titleOrders, cta: { label: t.ctaTestOrder, onClick: () => { setTestCheckoutURL(''); setModal('create_test_order'); } } },
    orphans: { title: t.titleOrphans },
    webhooks: { title: t.titleWebhooks },
    settings: { title: t.titleSettings },
    security: { title: t.titleSecurity },
  };

  // Global Keyboard-First Engine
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

  const onboardingSteps = useMemo(() => {
    const hasActiveChain = chainConfigs.some((c) => c.scanner_active);
    const hasProject = projects.length > 0;
    const hasWallet = wallets.some((w) => w.IsEnabled);
    const hasOrder = ordersTotal > 0;
    return [
      {
        id: 'chain',
        done: hasActiveChain,
        title: t.onboardStep1Title,
        desc: t.onboardStep1Desc,
        onClick: () => setPage('chains'),
      },
      {
        id: 'project',
        done: hasProject,
        title: t.onboardStep2Title,
        desc: t.onboardStep2Desc,
        onClick: () => { setPage('projects'); if (!demoMode) setModal('create_project'); },
      },
      {
        id: 'wallet',
        done: hasWallet,
        title: t.onboardStep3Title,
        desc: t.onboardStep3Desc,
        onClick: () => { setPage('wallets'); if (!demoMode) setModal('add_wallet'); },
      },
      {
        id: 'order',
        done: hasOrder,
        title: t.onboardStep4Title,
        desc: t.onboardStep4Desc,
        onClick: () => { setTestCheckoutURL(''); if (!demoMode) setModal('create_test_order'); else setPage('orders'); },
      },
    ];
  }, [chainConfigs, projects, wallets, ordersTotal, t, demoMode]);

  const onboardingDoneCount = onboardingSteps.filter((s) => s.done).length;
  const showOnboarding = !onboardingDismissed && onboardingDoneCount < onboardingSteps.length;
  const degradedScanners = useMemo(
    () => scanners.filter((s) => s.status !== 'healthy' || s.lag_blocks > scannerLagLimit(s.chain)),
    [scanners]
  );
  const failedWebhooksCount = useMemo(() => webhooks.filter((w) => w.Status === 'failed').length, [webhooks]);

  const liveInspectedOrder = useMemo(
    () => (inspectedOrder ? orders.find((o) => o.ID === inspectedOrder.ID) || inspectedOrder : null),
    [inspectedOrder, orders]
  );
  const liveInspectedWebhook = useMemo(
    () => (inspectedWebhook ? webhooks.find((w) => w.ID === inspectedWebhook.ID) || inspectedWebhook : null),
    [inspectedWebhook, webhooks]
  );

  const deepLinkedOrderRef = useRef(false);
  useEffect(() => {
    if (!dashboardLoaded || deepLinkedOrderRef.current) return;
    deepLinkedOrderRef.current = true;
    const oid = new URLSearchParams(window.location.search).get('order_id');
    if (oid) {
      const found = orders.find((o) => o.ID === oid);
      if (found) setInspectedOrder(found);
    }
  }, [dashboardLoaded, orders]);

  return {
    lang, t, toggleLang,
    initialized, authed, totpEnabled, usingExampleKey,
    page, setPage, modal, setModal, refreshing, dashboardLoaded, loadDashboard,
    username, setUsername, password, setPassword, totpCode, setTotpCode, totpRequired, authErr, doAuth, doDemoLogin, logout,
    toast, setToast, copiedKey, copyVal, pendingIds,
    confirmState, setConfirmState, confirmBusy, setConfirmBusy,
    liveInspectedOrder, openOrderDrawer, closeOrderDrawer,
    liveInspectedWebhook, setInspectedWebhook,
    cmdkOpen, setCmdkOpen, shortcutsOpen, setShortcutsOpen,
    selectedRowIdx, setSelectedRowIdx, expandedChains, setExpandedChains,
    showOnboarding, onboardingSteps, onboardingDoneCount,
    dismissOnboarding: () => { setOnboardingDismissed(true); localStorage.setItem('usdhook_onboarding_dismissed', '1'); },
    secretTab, setSecretTab, orderSearchRef,
    scanners, degradedScanners, chainCatalog, chainConfigs, projects, wallets, orders, ordersTotal,
    orderQuery, setOrderQuery, orderStatus, setOrderStatus, orderProjectId, setOrderProjectId,
    orderOffset, setOrderOffset, orderLimit, fetchOrders,
    orphans, webhooks, failedWebhooksCount, kpis, projectNameById, pageMeta,
    // Project modals
    projName, setProjName, webhookURL, setWebhookURL, easyPayEnabled, setEasyPayEnabled, createdSecrets, createProject,
    editProjName, setEditProjName, editProjWebhook, setEditProjWebhook, editProjTTL, setEditProjTTL, editProjGrace, setEditProjGrace,
    openEditProject, saveEditProject, rotateProjectSecrets, toggleProjectEasyPay,
    // Wallet modal
    walletProjID, setWalletProjID, walletChain, handleWalletChainChange, walletAsset, setWalletAsset, walletAddr, setWalletAddr,
    selectedWalletChainMeta, selectedWalletTokenMeta, addWalletsBatch, toggleWallet, deleteWallet,
    // Test order modal
    testProjID, setTestProjID, testAmount, setTestAmount, testChain, handleTestChainChange, testAsset, setTestAsset,
    testCheckoutURL, setTestCheckoutURL, selectedTestChainMeta, createTestOrder, cancelOrder, markOrderPaid,
    // Orphans & Webhooks
    bindOrderIDs, setBindOrderIDs, bindOrphan, resendWebhook,
    // Chains & Tokens
    editChain, editChainRPCs, setEditChainRPCs, editChainAPIKey, setEditChainAPIKey,
    editChainConfs, setEditChainConfs, editChainLookback, setEditChainLookback,
    editChainMaxRange, setEditChainMaxRange, editChainEnabled, setEditChainEnabled,
    rpcTestResult, rpcTesting, openEditChain, saveEditChain, toggleChainEnabled, runTestChainRPC,
    addTokenChain, newTokSymbol, setNewTokSymbol, newTokContract, setNewTokContract,
    newTokDecimals, setNewTokDecimals, newTokAliases, setNewTokAliases, newTokEnabled, setNewTokEnabled,
    probingToken, openAddToken, probeNewToken, createToken, toggleTokenEnabled, deleteToken,
    newChainID, setNewChainID, newChainName, setNewChainName, newChainEVMID, setNewChainEVMID,
    newChainStd, setNewChainStd, newChainRPCs, setNewChainRPCs, newChainTxExp, setNewChainTxExp,
    newChainTokExp, setNewChainTokExp, newChainConfs, setNewChainConfs, newChainEnabled, setNewChainEnabled,
    createCustomChain,
    // Settings
    rateMarkupBps, setRateMarkupBps, rateOverridesText, setRateOverridesText, saveRateSettings,
    previewAmount, setPreviewAmount, previewFiat, setPreviewFiat, runRatePreview, ratePreview,
    tgEnabled, setTgEnabled, hasTgToken, tgBotToken, setTgBotToken, tgChatID, setTgChatID, tgTesting, saveTelegramSettings, sendTestTelegram,
    scannerIntervalSec, setScannerIntervalSec, scannerIdleIntervalSec, setScannerIdleIntervalSec, saveScannerSettings,
    // Security
    curPass, setCurPass, newPass, setNewPass, changePassword,
    totpSetup, totpVerifyCode, setTotpVerifyCode, disableTotpPass, setDisableTotpPass,
    startTOTPSetup, enableTOTP, disableTOTP,
  };
}
