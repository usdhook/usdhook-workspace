import React from 'react';
import {
  IconAlert,
  IconFinance,
  IconFolder,
  IconLogOut,
  IconLogo,
  IconMoon,
  IconOverview,
  IconReceipt,
  IconRefresh,
  IconShield,
  IconSun,
  IconWallet,
  IconWebhook,
} from '../icons';
import type { AdminStrings } from './i18n';
import type { ChainConfigItem, Lang, NavPage } from './types';

type AdminSidebarProps = {
  lang: Lang;
  t: AdminStrings;
  theme: 'light' | 'dark';
  demoMode: boolean;
  page: NavPage;
  ordersTotal: number;
  projectsCount: number;
  walletsCount: number;
  chainConfigs: ChainConfigItem[];
  orphansCount: number;
  webhooksCount: number;
  totpEnabled: boolean;
  onSelectPage: (next: NavPage) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
};

export function AdminSidebar({
  lang,
  t,
  theme,
  demoMode,
  page,
  ordersTotal,
  projectsCount,
  walletsCount,
  chainConfigs,
  orphansCount,
  webhooksCount,
  totpEnabled,
  onSelectPage,
  onToggleLang,
  onToggleTheme,
  onOpenShortcuts,
  onLogout,
}: AdminSidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-brand-left">
          <IconLogo size={24} />
          <span className="sidebar-brand-title">USDHook</span>
          <span className="sidebar-brand-tag">{demoMode ? 'Demo' : '0% Fee'}</span>
        </div>
        <div className="sidebar-mobile-tools">
          <button className="btn btn-ghost btn-sm btn-icon-compact" onClick={onToggleLang}>
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button
            className="btn btn-ghost btn-sm btn-icon-compact"
            onClick={onToggleTheme}
            title={theme === 'light' ? t.dark : t.light}
          >
            {theme === 'light' ? <IconMoon size={14} /> : <IconSun size={14} />}
          </button>
          <button className="btn btn-ghost btn-sm btn-icon-compact" onClick={onLogout} title={t.logout}>
            <IconLogOut size={14} />
          </button>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-label">{t.secWorkspace}</div>
        <button className={`nav-item ${page === 'overview' ? 'active' : ''}`} onClick={() => onSelectPage('overview')}>
          <span className="nav-item-left"><IconOverview /> {t.navOverview}</span>
        </button>
        <button className={`nav-item ${page === 'finance' ? 'active' : ''}`} onClick={() => onSelectPage('finance')}>
          <span className="nav-item-left"><IconFinance /> {t.navFinance}</span>
        </button>

        <div className="nav-section-label">{t.secPayments}</div>
        <button className={`nav-item ${page === 'orders' ? 'active' : ''}`} onClick={() => onSelectPage('orders')}>
          <span className="nav-item-left"><IconReceipt /> {t.navOrders}</span>
          <span className="nav-count">{ordersTotal}</span>
        </button>
        <button className={`nav-item ${page === 'projects' ? 'active' : ''}`} onClick={() => onSelectPage('projects')}>
          <span className="nav-item-left"><IconFolder /> {t.navProjects}</span>
          <span className="nav-count">{projectsCount}</span>
        </button>
        <button className={`nav-item ${page === 'wallets' ? 'active' : ''}`} onClick={() => onSelectPage('wallets')}>
          <span className="nav-item-left"><IconWallet /> {t.navWallets}</span>
          <span className="nav-count">{walletsCount}</span>
        </button>
        <button className={`nav-item ${page === 'chains' ? 'active' : ''}`} onClick={() => onSelectPage('chains')}>
          <span className="nav-item-left"><IconShield /> {t.navChains}</span>
          <span className="nav-count">
            {chainConfigs.filter((ch) => ch.scanner_active).length}/{chainConfigs.length}
          </span>
        </button>

        <div className="nav-section-label">{t.secOps}</div>
        <button className={`nav-item ${page === 'orphans' ? 'active' : ''}`} onClick={() => onSelectPage('orphans')}>
          <span className="nav-item-left"><IconAlert /> {t.navOrphans}</span>
          {orphansCount > 0 && <span className="nav-count nav-count-warn">{orphansCount}</span>}
        </button>
        <button className={`nav-item ${page === 'webhooks' ? 'active' : ''}`} onClick={() => onSelectPage('webhooks')}>
          <span className="nav-item-left"><IconWebhook /> {t.navWebhooks}</span>
          <span className="nav-count">{webhooksCount}</span>
        </button>
        <button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => onSelectPage('settings')}>
          <span className="nav-item-left"><IconRefresh /> {t.navSettings}</span>
        </button>
        <button className={`nav-item ${page === 'security' ? 'active' : ''}`} onClick={() => onSelectPage('security')}>
          <span className="nav-item-left"><IconShield /> {t.navSecurity}</span>
          {totpEnabled && <span className="nav-count nav-count-success">2FA</span>}
        </button>
      </nav>

      <div className="sidebar-footer">
        <button className="btn btn-ghost btn-sm" onClick={onToggleLang}>
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onToggleTheme} title={theme === 'light' ? t.dark : t.light}>
          {theme === 'light' ? <IconMoon size={14} /> : <IconSun size={14} />}
        </button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={onOpenShortcuts} title={t.shortcutsTitle}>
          <span className="kbd">?</span>
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onLogout}>
          <IconLogOut size={14} /> {t.logout}
        </button>
      </div>
    </aside>
  );
}
