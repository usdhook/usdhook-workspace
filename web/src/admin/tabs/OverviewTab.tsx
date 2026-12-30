import React, { useEffect, useState } from 'react';
import { EmptyState, safeFetchJSON, StatusBadge } from '../../lib/ui';
import { formatUSD, resolveLocalTimezone, type FinanceReport } from '../finance/financeTypes';
import { ChainAssetBadge, ChainIcon, formatChainName } from '../../components/cryptoIcons';
import { IconAlert, IconCheck, IconExternal, IconReceipt, IconShield, IconSparkles, IconWebhook } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem, Lang, NavPage, ScannerHealth } from '../types';

type OnboardingStep = {
  id: string;
  title: string;
  desc: string;
  done: boolean;
  onClick: () => void;
};

type OverviewTabProps = {
  lang: Lang;
  t: AdminStrings;
  demoMode: boolean;
  showOnboarding: boolean;
  onboardingSteps: OnboardingStep[];
  onboardingDoneCount: number;
  onDismissOnboarding: () => void;
  orphans: any[];
  degradedScanners: ScannerHealth[];
  failedWebhooksCount: number;
  chainConfigs: ChainConfigItem[];
  scanners: ScannerHealth[];
  scannerLagLimit: (chainID: string) => number;
  kpis: { paidVolume: number; enabledWallets: number };
  ordersTotal: number;
  wallets: any[];
  projects: any[];
  orders: any[];
  setPage: (p: NavPage) => void;
  openEditChain: (c: ChainConfigItem) => void;
  openOrderDrawer: (o: any) => void;
  onOpenTestOrder: () => void;
  refreshTick: number;
};

export function OverviewTab(props: OverviewTabProps) {
  const {
    lang, t, demoMode, showOnboarding, onboardingSteps, onboardingDoneCount, onDismissOnboarding,
    orphans, degradedScanners, failedWebhooksCount, chainConfigs, scanners, scannerLagLimit,
    kpis, ordersTotal, wallets, projects, orders, setPage, openEditChain, openOrderDrawer, onOpenTestOrder,
    refreshTick,
  } = props;
  const [fin, setFin] = useState<FinanceReport | null>(null);
  useEffect(() => {
    let alive = true;
    const tz = encodeURIComponent(resolveLocalTimezone());
    void safeFetchJSON(`/admin/api/finance/report?preset=30d&tz=${tz}`).then((res) => {
      if (alive && res.ok && res.data) setFin(res.data as FinanceReport);
    });
    return () => { alive = false; };
  }, [refreshTick]);

  return (
    <>
      {showOnboarding && (
        <div className="onboarding-card">
          <div className="onboarding-head">
            <div className="inline-flex-gap-8">
              <span className="text-primary inline-flex"><IconSparkles size={16} /></span>
              <div>
                <div className="onboarding-title">{t.onboardingTitle}</div>
                <div className="onboarding-sub">
                  {t.onboardingSub
                    .replace('{done}', String(onboardingDoneCount))
                    .replace('{total}', String(onboardingSteps.length))}
                </div>
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={onDismissOnboarding}>
              {t.onboardingDismiss}
            </button>
          </div>
          <div className="onboarding-steps">
            {onboardingSteps.map((step) => (
              <button key={step.id} type="button" className={`onboarding-step ${step.done ? 'done' : ''}`} onClick={step.onClick}>
                <div className="onboarding-step-head">
                  <span className="onboarding-step-title">{step.title}</span>
                  {step.done && (
                    <span className="onboarding-step-check">
                      <IconCheck size={14} />
                    </span>
                  )}
                </div>
                <span className="onboarding-step-desc">{step.desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {(orphans.length > 0 || degradedScanners.length > 0 || failedWebhooksCount > 0) && (
        <div className="health-strip">
          {orphans.length > 0 && (
            <button type="button" className="health-chip health-chip-warn" onClick={() => setPage('orphans')}>
              <IconAlert size={14} />
              <span>{t.healthOrphans.replace('{n}', String(orphans.length))}</span>
            </button>
          )}
          {degradedScanners.map((s) => (
            <button
              key={s.chain}
              type="button"
              className="health-chip health-chip-danger"
              onClick={() => {
                const cfg = chainConfigs.find((c) => c.chain_id === s.chain);
                if (cfg) openEditChain(cfg);
                else setPage('chains');
              }}
            >
              <IconAlert size={14} />
              <span>
                {t.healthScannerDegraded
                  .replace('{chain}', s.chain.toUpperCase())
                  .replace('{lag}', String(s.lag_blocks))}
              </span>
            </button>
          ))}
          {failedWebhooksCount > 0 && (
            <button type="button" className="health-chip health-chip-danger" onClick={() => setPage('webhooks')}>
              <IconWebhook size={14} />
              <span>{t.healthFailedWebhooks.replace('{n}', String(failedWebhooksCount))}</span>
            </button>
          )}
        </div>
      )}

      <div className="kpi-grid-2">
        <div className="kpi-card clickable" onClick={() => setPage('finance')}>
          <div className="kpi-label">{t.kpiTodayRevenue}</div>
          <div className="kpi-value mono">{fin ? formatUSD(fin.today?.volume_usd) : '—'}</div>
          <div className="kpi-sub">{t.kpiTodayRevenueSub.replace('{n}', String(fin?.today?.order_count ?? 0))}</div>
        </div>
        <div className="kpi-card clickable" onClick={() => setPage('finance')}>
          <div className="kpi-label">{t.kpi30dRevenue}</div>
          <div className="kpi-value mono">{fin ? formatUSD(fin.period?.volume_usd) : '—'}</div>
          <div className="kpi-sub">{t.kpi30dRevenueSub.replace('{n}', String(fin?.period?.order_count ?? 0))}</div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card clickable" onClick={() => setPage('orders')} title={t.kpiViewAllOrders}>
          <div className="kpi-label">{t.kpiVolume}</div>
          <div className="kpi-value mono">${kpis.paidVolume.toFixed(2)}</div>
          <div className="kpi-sub">{t.kpiVolumeSub}</div>
        </div>
        <div className="kpi-card clickable" onClick={() => setPage('orders')}>
          <div className="kpi-label">{t.kpiOrders}</div>
          <div className="kpi-value mono">{ordersTotal}</div>
          <div className="kpi-sub">{t.kpiOrdersSub}</div>
        </div>
        <div className="kpi-card clickable" onClick={() => setPage('wallets')}>
          <div className="kpi-label">{t.kpiWallets}</div>
          <div className="kpi-value mono">
            {kpis.enabledWallets} <span className="kpi-value-sub">/ {wallets.length}</span>
          </div>
          <div className="kpi-sub">{t.kpiWalletsSub.replace('{n}', String(projects.length))}</div>
        </div>
        <div className="kpi-card clickable" onClick={() => setPage('orphans')}>
          <div className="kpi-label">{t.kpiOrphans}</div>
          <div className={`kpi-value mono${orphans.length > 0 ? ' text-warn' : ''}`}>{orphans.length}</div>
          <div className="kpi-sub">{t.kpiOrphansSub}</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">{t.scannerTitle}</h3>
            <div className="panel-subtitle">{t.scannerSub}</div>
          </div>
          <span className="badge badge-neutral">{t.scannerCount.replace('{n}', String(scanners.length))}</span>
        </div>
        {scanners.length > 0 ? (
          <div className="scanner-grid">
            {scanners.map((s) => {
              const cfg = chainConfigs.find((c) => c.chain_id === s.chain);
              const lagWarn = s.lag_blocks > scannerLagLimit(s.chain);
              return (
                <div
                  className={`scanner-item ${cfg ? 'clickable' : ''}`}
                  key={s.chain}
                  onClick={() => cfg && openEditChain(cfg)}
                  title={cfg ? t.scannerClickTip : undefined}
                >
                  <div className="scanner-item-head">
                    <div className="scanner-item-title">
                      <ChainIcon chain={s.chain} size={18} />
                      <span>{formatChainName(s.chain)}</span>
                    </div>
                    <StatusBadge status={s.status} lang={lang} />
                  </div>
                  <div className="mono scanner-item-meta">
                    {t.scannerCursorLabel}: {s.scanned_block} / {t.scannerLatestLabel}: {s.latest_block}
                  </div>
                  <div className={`mono scanner-item-lag${lagWarn ? ' text-warn' : ''}`}>
                    {t.scannerLagLabel.replace('{n}', String(s.lag_blocks))}
                  </div>
                  {s.last_error && <div className="scanner-item-err">{s.last_error}</div>}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<IconShield size={20} />}
            title={t.scannerEmptyTitle}
            description={t.scannerEmpty}
            action={{ label: t.scannerEmptyAction, onClick: () => setPage('chains') }}
          />
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">{t.recentOrders}</h3>
            <div className="panel-subtitle">{t.recentOrdersSub}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => setPage('orders')}>{t.viewAll}</button>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.thOrderId}</th>
                <th>{t.thMerchantOrder}</th>
                <th>{t.thChainAsset}</th>
                <th>{t.thExpected}</th>
                <th>{t.thStatus}</th>
                <th>{t.thCheckout}</th>
              </tr>
            </thead>
            <tbody>
              {orders.slice(0, 8).map((o) => (
                <tr key={o.ID} className="row-clickable" onClick={() => openOrderDrawer(o)}>
                  <td className="mono text-sm">{o.ID}</td>
                  <td className="font-medium">{o.MerchantOrderID}</td>
                  <td>
                    {o.Chain ? (
                      <ChainAssetBadge chain={o.Chain} asset={o.Asset} size={16} />
                    ) : (
                      <span className="text-muted">{t.awaitSelect}</span>
                    )}
                  </td>
                  <td className="mono font-semibold">{o.ExpectedAmount || '-'}</td>
                  <td><StatusBadge status={o.Status} lang={lang} /></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <a href={`/checkout/${o.CheckoutToken}`} target="_blank" rel="noreferrer" className="table-inline-link">
                      {t.openCheckout} <IconExternal size={12} />
                    </a>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<IconReceipt size={20} />}
                      title={t.recentEmptyTitle}
                      description={t.recentEmptyDesc}
                      action={!demoMode ? { label: t.ctaTestOrder, onClick: onOpenTestOrder } : undefined}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
