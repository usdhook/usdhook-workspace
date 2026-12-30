import React, { useMemo, useRef } from 'react';
import { AdminBootSkeleton, ConfirmDialog, DashboardSkeleton, ToastItem } from './lib/ui';
import { CommandItem, CommandPalette, ShortcutsModal } from './components/CommandPalette';
import { OrderDrawer, WebhookDrawer } from './components/OrderDrawer';
import {
  IconAlert,
  IconCommand,
  IconDownload,
  IconFinance,
  IconFolder,
  IconMoon,
  IconOverview,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconSearch,
  IconShield,
  IconSun,
  IconWallet,
  IconWebhook,
} from './icons';
import { AdminAuthView } from './admin/AdminAuthView';
import { AdminSidebar } from './admin/AdminSidebar';
import { buildOrdersExportURL } from './admin/helpers';
import { useAdminController } from './admin/useAdminController';
import { AdminModals } from './admin/modals';
import { AdminTabContent } from './admin/tabs';

export default function AdminPage({
  theme,
  onToggleTheme,
  demoMode = false,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  demoMode?: boolean;
}) {
  const c = useAdminController(demoMode);
  const { lang, t } = c;
  const cRef = useRef(c);
  cRef.current = c;
  const toggleThemeRef = useRef(onToggleTheme);
  toggleThemeRef.current = onToggleTheme;

  const commandItems = useMemo<CommandItem[]>(() => {
    const gNav = lang === 'zh' ? '跳转页面' : 'Navigate';
    const gAct = lang === 'zh' ? '快捷操作' : 'Actions';
    const gPref = lang === 'zh' ? '偏好设置' : 'Preferences';
    return [
      { id: 'nav-overview', group: gNav, label: t.navOverview, keywords: 'overview dashboard home', shortcut: 'G O', icon: <IconOverview size={14} />, onSelect: () => cRef.current.setPage('overview') },
      { id: 'nav-finance', group: gNav, label: t.navFinance, keywords: 'finance revenue report assets ledger csv', shortcut: 'G F', icon: <IconFinance size={14} />, onSelect: () => cRef.current.setPage('finance') },
      { id: 'nav-orders', group: gNav, label: t.navOrders, keywords: 'orders payments', shortcut: 'G D', icon: <IconReceipt size={14} />, onSelect: () => cRef.current.setPage('orders') },
      { id: 'nav-projects', group: gNav, label: t.navProjects, keywords: 'projects api keys secrets', shortcut: 'G P', icon: <IconFolder size={14} />, onSelect: () => cRef.current.setPage('projects') },
      { id: 'nav-wallets', group: gNav, label: t.navWallets, keywords: 'wallets watch address', shortcut: 'G W', icon: <IconWallet size={14} />, onSelect: () => cRef.current.setPage('wallets') },
      { id: 'nav-chains', group: gNav, label: t.navChains, keywords: 'chains tokens rpc stablecoin', shortcut: 'G C', icon: <IconShield size={14} />, onSelect: () => cRef.current.setPage('chains') },
      { id: 'nav-orphans', group: gNav, label: t.navOrphans, keywords: 'orphans unmatched bind', shortcut: 'G R', icon: <IconAlert size={14} />, onSelect: () => cRef.current.setPage('orphans') },
      { id: 'nav-webhooks', group: gNav, label: t.navWebhooks, keywords: 'webhooks callback easypay', shortcut: 'G H', icon: <IconWebhook size={14} />, onSelect: () => cRef.current.setPage('webhooks') },
      { id: 'nav-settings', group: gNav, label: t.navSettings, keywords: 'settings fx rate telegram', shortcut: 'G S', icon: <IconRefresh size={14} />, onSelect: () => cRef.current.setPage('settings') },
      { id: 'nav-security', group: gNav, label: t.navSecurity, keywords: 'security password 2fa totp', icon: <IconShield size={14} />, onSelect: () => cRef.current.setPage('security') },
      ...(!demoMode
        ? [
            { id: 'act-project', group: gAct, label: t.ctaNewProject, keywords: 'new create project', icon: <IconPlus size={14} />, onSelect: () => { cRef.current.setPage('projects'); cRef.current.setModal('create_project'); } },
            { id: 'act-wallet', group: gAct, label: t.ctaAddWallet, keywords: 'add bind wallet', icon: <IconPlus size={14} />, onSelect: () => { cRef.current.setPage('wallets'); cRef.current.setModal('add_wallet'); } },
            { id: 'act-test', group: gAct, label: t.ctaTestOrder, keywords: 'test checkout order', icon: <IconPlus size={14} />, onSelect: () => { cRef.current.setTestCheckoutURL(''); cRef.current.setModal('create_test_order'); } },
            { id: 'act-chain', group: gAct, label: t.ctaAddChain, keywords: 'add evm chain', icon: <IconPlus size={14} />, onSelect: () => { cRef.current.setPage('chains'); cRef.current.setModal('add_chain'); } },
          ]
        : []),
      { id: 'act-refresh', group: gAct, label: t.refresh, keywords: 'refresh reload sync', shortcut: 'R', icon: <IconRefresh size={14} />, onSelect: () => void cRef.current.loadDashboard() },
      { id: 'pref-theme', group: gPref, label: theme === 'light' ? (lang === 'zh' ? '切换到深色主题' : 'Switch to Dark Theme') : (lang === 'zh' ? '切换到浅色主题' : 'Switch to Light Theme'), keywords: 'theme dark light', icon: theme === 'light' ? <IconMoon size={14} /> : <IconSun size={14} />, onSelect: () => toggleThemeRef.current() },
      { id: 'pref-lang', group: gPref, label: lang === 'zh' ? 'Switch Language to English' : '切换界面语言为中文', keywords: 'language zh en', onSelect: () => cRef.current.toggleLang() },
      { id: 'pref-keys', group: gPref, label: lang === 'zh' ? '查看全部快捷键' : 'View Keyboard Shortcuts', keywords: 'shortcuts help keys', shortcut: '?', onSelect: () => cRef.current.setShortcutsOpen(true) },
    ];
  }, [lang, theme, demoMode, t]);

  if (c.initialized === null && !c.authed) {
    return <AdminBootSkeleton />;
  }

  if (!c.authed) {
    return (
      <AdminAuthView
        needSetup={c.initialized === false}
        demoMode={demoMode}
        lang={lang}
        theme={theme}
        t={t}
        username={c.username}
        setUsername={c.setUsername}
        password={c.password}
        setPassword={c.setPassword}
        totpRequired={c.totpRequired}
        totpCode={c.totpCode}
        setTotpCode={c.setTotpCode}
        authErr={c.authErr}
        busy={c.authBusy}
        onToggleLang={c.toggleLang}
        onToggleTheme={onToggleTheme}
        onSubmit={c.doAuth}
        onDemoLogin={c.doDemoLogin}
      />
    );
  }

  const activeMeta = c.pageMeta[c.page];

  return (
    <div className="admin-shell">
      <AdminSidebar
        lang={lang}
        t={t}
        theme={theme}
        demoMode={demoMode}
        page={c.page}
        ordersTotal={c.ordersTotal}
        projectsCount={c.projects.length}
        walletsCount={c.wallets.length}
        chainConfigs={c.chainConfigs}
        orphansCount={c.orphans.length}
        webhooksCount={c.webhooks.length}
        totpEnabled={c.totpEnabled}
        onSelectPage={c.setPage}
        onToggleLang={c.toggleLang}
        onToggleTheme={onToggleTheme}
        onOpenShortcuts={() => c.setShortcutsOpen(true)}
        onLogout={c.logout}
      />

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-title-wrap">
            <h1 className="topbar-title">{activeMeta.title}</h1>
            {demoMode && (
              <span className="badge badge-neutral" title={t.demoReadOnlyTip}>
                {t.demoReadOnlyBadge}
              </span>
            )}
          </div>
          <div className="topbar-actions">
            <button type="button" className="cmdk-trigger-btn" onClick={() => c.setCmdkOpen(true)} title={t.cmdTriggerTitle}>
              <IconSearch size={13} />
              <span className="cmdk-label">{t.cmdTrigger}</span>
              <span className="kbd"><IconCommand size={10} />K</span>
            </button>
            {c.page === 'orders' && (
              <a
                href={buildOrdersExportURL({
                  projectId: c.orderProjectId,
                  status: c.orderStatus !== 'all' ? c.orderStatus : '',
                  query: c.orderQuery.trim(),
                })}
                className="btn btn-secondary btn-no-underline"
              >
                <IconDownload size={14} /> {t.exportCsv}
              </a>
            )}
            <button className="btn btn-secondary" onClick={c.loadDashboard} disabled={c.refreshing} title={t.refreshShortcut}>
              <IconRefresh size={14} className={c.refreshing ? 'spin' : undefined} /> {c.refreshing ? t.syncing : t.refresh}
            </button>
            {activeMeta.cta && (
              <button
                className="btn btn-primary"
                disabled={demoMode}
                title={demoMode ? t.demoDisabledTip : `${activeMeta.cta.label} (N)`}
                onClick={activeMeta.cta.onClick}
              >
                <IconPlus size={14} /> {activeMeta.cta.label}
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
          {c.usingExampleKey && (
            <div className="callout callout-danger mb-16">
              <IconAlert size={16} />
              <span>{t.exampleKeyWarning}</span>
            </div>
          )}
          {!c.dashboardLoaded ? <DashboardSkeleton /> : <AdminTabContent c={c} demoMode={demoMode} />}
        </main>
      </div>

      <AdminModals c={c} />

      <OrderDrawer
        order={c.liveInspectedOrder}
        projectName={c.liveInspectedOrder ? c.projectNameById(c.liveInspectedOrder.ProjectID) : ''}
        explorerTxBaseUrl={
          c.liveInspectedOrder?.Chain
            ? c.chainConfigs.find((ch) => ch.chain_id === c.liveInspectedOrder.Chain)?.explorer_tx_base_url
            : undefined
        }
        webhooks={c.webhooks}
        lang={lang}
        copiedKey={c.copiedKey}
        demoMode={demoMode}
        pendingIds={c.pendingIds}
        onCopy={c.copyVal}
        onMarkPaid={c.markOrderPaid}
        onCancelOrder={c.cancelOrder}
        onResendWebhook={c.resendWebhook}
        onClose={c.closeOrderDrawer}
      />
      <WebhookDrawer
        webhook={c.liveInspectedWebhook}
        lang={lang}
        demoMode={demoMode}
        pendingIds={c.pendingIds}
        onResend={c.resendWebhook}
        onOpenOrder={(orderID) => {
          c.setInspectedWebhook(null);
          const found = c.orders.find((o) => o.ID === orderID);
          if (found) {
            c.openOrderDrawer(found);
          } else {
            c.setPage('orders');
            c.setOrderQuery(orderID);
            c.setOrderOffset(0);
            void c.fetchOrders(orderID, 'all', 0);
          }
        }}
        onClose={() => c.setInspectedWebhook(null)}
      />
      {c.confirmState && (
        <ConfirmDialog
          title={c.confirmState.title}
          description={c.confirmState.description}
          consequences={c.confirmState.consequences}
          confirmLabel={c.confirmState.confirmLabel}
          cancelLabel={t.cancel}
          danger={c.confirmState.danger}
          busy={c.confirmBusy}
          onCancel={() => !c.confirmBusy && c.setConfirmState(null)}
          onConfirm={async () => {
            c.setConfirmBusy(true);
            try {
              await c.confirmState?.onConfirm();
              c.setConfirmState(null);
            } finally {
              c.setConfirmBusy(false);
            }
          }}
        />
      )}
      <CommandPalette
        open={c.cmdkOpen}
        lang={lang}
        items={commandItems}
        onClose={() => c.setCmdkOpen(false)}
        onSearchOrder={(q) => {
          c.setPage('orders');
          c.setOrderQuery(q);
          c.setOrderStatus('all');
          c.setOrderOffset(0);
          void c.fetchOrders(q, 'all', 0);
        }}
      />
      <ShortcutsModal open={c.shortcutsOpen} lang={lang} onClose={() => c.setShortcutsOpen(false)} />
      {c.toast && <ToastItem toast={c.toast} onDismiss={() => c.setToast(null)} />}
    </div>
  );
}
