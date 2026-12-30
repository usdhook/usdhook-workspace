import { useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJSON } from '../lib/ui';
import { readPageFromURL } from './helpers';
import { ADMIN_I18N } from './i18n';
import type { CatalogChain, ChainConfigItem, Lang, ModalKind, NavPage, ScannerHealth } from './types';
import { parseRPCList, ResourceKey, scannerLagLimit, useAdminChains } from './hooks/useAdminChains';
import { useAdminFeedback } from './hooks/useAdminFeedback';
import { ConfirmState, useAdminOperations } from './hooks/useAdminOperations';
import { useAdminSettings } from './hooks/useAdminSettings';
import { useAdminShortcuts } from './hooks/useAdminShortcuts';

export type { ConfirmState };
export { parseRPCList, scannerLagLimit };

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
  const [refreshTick, setRefreshTick] = useState(0);
  const [dashboardLoaded, setDashboardLoaded] = useState(false);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);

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

  const feedback = useAdminFeedback(t);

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
      if (orderQuery.trim() !== '' || orderStatus !== 'all' || orderProjectId !== '') {
        setOrderQuery('');
        setOrderStatus('all');
        setOrderProjectId('');
        setOrderOffset(0);
        void fetchOrders('', 'all', 0, '');
      }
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
    if (o?.ID && !o.TxHash && o.Status !== 'created' && o.Status !== 'pending') {
      void safeFetchJSON(`/admin/api/orders/${encodeURIComponent(o.ID)}`).then((res) => {
        if (!res.ok || !res.data?.ID) return;
        setInspectedOrder((cur: any) => (cur?.ID === o.ID ? { ...cur, ...res.data } : cur));
      });
    }
  };

  const closeOrderDrawer = () => {
    setInspectedOrder(null);
    syncOrderIdToURL(null);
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
      if (!keepalive) feedback.showToast('error', res.data.error || errFallback);
      return null;
    }
    return res.data;
  };

  const refreshResourcesRef = useRef<(targets: ResourceKey[]) => Promise<void>>(async () => {});
  const refreshResources = (targets: ResourceKey[]) => refreshResourcesRef.current(targets);

  const projectNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projects) m.set(p.ID, p.Name);
    return m;
  }, [projects]);
  const projectNameById = (id: string) => projectNameMap.get(id) || id;

  const ops = useAdminOperations({
    t, chainCatalog, projects, setProjects, wallets, setWallets, orders, setOrders, webhooks, setWebhooks,
    inspectedOrder, setInspectedOrder, modalBusy, setModalBusy, setModal, setSecretTab, setConfirmState,
    projectNameById, apiMutate, fetchOrders, refreshResources,
    showToast: feedback.showToast, setPending: feedback.setPending, scheduleUndoable: feedback.scheduleUndoable,
  });

  const chains = useAdminChains({
    t, csrf, chainConfigs, setChainConfigs, modalBusy, setModalBusy, setModal,
    apiMutate, refreshResources,
    showToast: feedback.showToast, setPending: feedback.setPending, scheduleUndoable: feedback.scheduleUndoable,
  });

  const { hydrateSettings, ...settings } = useAdminSettings({
    t, setCsrf, setTotpEnabled, apiMutate, refreshResources, showToast: feedback.showToast,
  });

  refreshResourcesRef.current = async (targets: ResourceKey[]) => {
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
          jobs.push(safeFetchJSON('/admin/api/settings').then((r) => { if (r.ok) hydrateSettings(r.data); }));
          break;
        case 'projects':
          jobs.push(safeFetchJSON('/admin/api/projects').then((r) => {
            if (!r.ok) return;
            const items = r.data.items || [];
            setProjects(items);
            if (items.length > 0) {
              ops.setWalletProjID((prev) => prev || items[0].ID);
              ops.setTestProjID((prev) => prev || items[0].ID);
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
      setRefreshTick((n) => n + 1);
      setDashboardLoaded(true);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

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

  const doAuth = async (endpoint: '/admin/api/login' | '/admin/api/setup') => {
    if (authBusy) return;
    setAuthErr('');
    setAuthBusy(true);
    try {
      const payload: any = { username: username.trim(), password };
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
        const loginRes = await safeFetchJSON('/admin/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: username.trim(), password }),
        });
        if (!loginRes.ok) {
          setAuthErr(loginRes.data.error || t.loginFailed);
          return;
        }
      }
      setPassword('');
      setTotpCode('');
      setTotpRequired(false);
      await loadDashboard();
    } finally {
      setAuthBusy(false);
    }
  };

  const doDemoLogin = async () => {
    if (authBusy) return;
    setAuthErr('');
    setAuthBusy(true);
    try {
      const res = await safeFetchJSON('/api/demo/admin-login', { method: 'POST' });
      if (!res.ok) {
        setAuthErr(res.data.error || 'Demo login failed');
        return;
      }
      await loadDashboard();
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = async () => {
    await safeFetchJSON('/admin/api/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } });
    setAuthed(false);
    setDashboardLoaded(false);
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

  const pageMeta: Record<NavPage, { title: string; cta?: { label: string; onClick: () => void } }> = {
    overview: { title: t.titleOverview, cta: { label: t.ctaTestCheckout, onClick: () => { ops.setTestCheckoutURL(''); setModal('create_test_order'); } } },
    finance: { title: t.titleFinance },
    projects: { title: t.titleProjects, cta: { label: t.ctaNewProject, onClick: () => setModal('create_project') } },
    wallets: { title: t.titleWallets, cta: { label: t.ctaAddWallet, onClick: () => setModal('add_wallet') } },
    chains: { title: t.titleChains, cta: { label: t.ctaAddChain, onClick: () => setModal('add_chain') } },
    orders: { title: t.titleOrders, cta: { label: t.ctaTestOrder, onClick: () => { ops.setTestCheckoutURL(''); setModal('create_test_order'); } } },
    orphans: { title: t.titleOrphans },
    webhooks: { title: t.titleWebhooks },
    settings: { title: t.titleSettings },
    security: { title: t.titleSecurity },
  };

  useAdminShortcuts({
    authed, demoMode, page, setPage, cmdkOpen, setCmdkOpen, shortcutsOpen, setShortcutsOpen,
    modal, confirmState, orders, webhooks, selectedRowIdx, setSelectedRowIdx,
    orderSearchRef, pendingUndoRef: feedback.pendingUndoRef, pageMeta, loadDashboard,
    openOrderDrawer, setInspectedWebhook,
  });

  const onboardingSteps = useMemo(() => {
    const hasActiveChain = chainConfigs.some((c) => c.scanner_active);
    const hasProject = projects.length > 0;
    const hasWallet = wallets.some((w) => w.IsEnabled);
    const hasOrder = ordersTotal > 0;
    return [
      { id: 'chain', done: hasActiveChain, title: t.onboardStep1Title, desc: t.onboardStep1Desc, onClick: () => setPage('chains') },
      { id: 'project', done: hasProject, title: t.onboardStep2Title, desc: t.onboardStep2Desc, onClick: () => { setPage('projects'); if (!demoMode) setModal('create_project'); } },
      { id: 'wallet', done: hasWallet, title: t.onboardStep3Title, desc: t.onboardStep3Desc, onClick: () => { setPage('wallets'); if (!demoMode) setModal('add_wallet'); } },
      { id: 'order', done: hasOrder, title: t.onboardStep4Title, desc: t.onboardStep4Desc, onClick: () => { ops.setTestCheckoutURL(''); if (!demoMode) setModal('create_test_order'); else setPage('orders'); } },
    ];
  }, [chainConfigs, projects, wallets, ordersTotal, t, demoMode]);

  const onboardingDoneCount = onboardingSteps.filter((s) => s.done).length;
  const showOnboarding = !onboardingDismissed && onboardingDoneCount < onboardingSteps.length;
  const degradedScanners = useMemo(
    () => scanners.filter((s) => s.status !== 'healthy' || s.lag_blocks > scannerLagLimit(s.chain)),
    [scanners]
  );
  const failedWebhooksCount = useMemo(() => webhooks.filter((w) => w.Status === 'failed').length, [webhooks]);

  const liveInspectedOrder = useMemo(() => {
    if (!inspectedOrder) return null;
    const latest = orders.find((o) => o.ID === inspectedOrder.ID);
    if (!latest) return inspectedOrder;
    return {
      ...latest,
      TxHash: latest.TxHash || inspectedOrder.TxHash,
      Confirmations: latest.Confirmations ?? inspectedOrder.Confirmations,
    };
  }, [inspectedOrder, orders]);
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
    page, setPage, modal, setModal, refreshing, refreshTick, dashboardLoaded, loadDashboard,
    username, setUsername, password, setPassword, totpCode, setTotpCode, totpRequired, authErr, authBusy, modalBusy, doAuth, doDemoLogin, logout,
    toast: feedback.toast, setToast: feedback.setToast, copiedKey: feedback.copiedKey, copyVal: feedback.copyVal, pendingIds: feedback.pendingIds,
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
    ...ops,
    ...chains,
    ...settings,
  };
}
