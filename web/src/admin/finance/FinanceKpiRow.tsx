import React from 'react';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';
import { FinanceReport, formatUSD, ft, parseNum } from './financeTypes';

type FinanceKpiRowProps = {
  lang: Lang;
  t: AdminStrings;
  report: FinanceReport;
  onNavigateOrders: (status?: string) => void;
  onNavigateOrphans: () => void;
};

function DeltaBadge({ deltaPct }: { deltaPct: string | null }) {
  if (deltaPct === null || deltaPct === undefined || deltaPct === '') {
    return <span className="fin-delta-badge fin-delta-flat">--</span>;
  }
  const n = parseNum(deltaPct);
  const cls = n > 0 ? 'fin-delta-up' : n < 0 ? 'fin-delta-down' : 'fin-delta-flat';
  const sign = n > 0 ? '+' : '';
  return <span className={`fin-delta-badge ${cls} mono`}>{`${sign}${n.toFixed(1)}%`}</span>;
}

export function FinanceKpiRow({
  lang,
  t,
  report,
  onNavigateOrders,
  onNavigateOrphans,
}: FinanceKpiRowProps) {
  const { today, period, exceptions } = report;

  const assetEntries = Object.entries(period.by_asset || {})
    .filter(([, v]) => parseNum(v) > 0)
    .sort((a, b) => parseNum(b[1]) - parseNum(a[1]));

  const hasExceptions =
    exceptions.underpaid_count > 0 ||
    exceptions.overpaid_count > 0 ||
    exceptions.orphan_count > 0;

  return (
    <div className="kpi-grid">
      <div className="kpi-card">
        <div className="fin-kpi-head">
          <span className="kpi-label">{ft(t, lang, 'finTodayRevenue')}</span>
          <DeltaBadge deltaPct={today.delta_pct} />
        </div>
        <div className="kpi-value mono">{formatUSD(today.volume_usd)}</div>
        <div className="kpi-sub">
          {ft(t, lang, 'finOrdersCount').replace('{n}', String(today.order_count))}
          {' · '}
          {ft(t, lang, 'finVsYesterday')} ({formatUSD(today.prev_same_time_usd)})
        </div>
      </div>

      <div className="kpi-card">
        <div className="fin-kpi-head">
          <span className="kpi-label">{ft(t, lang, 'finPeriodRevenue')}</span>
          <DeltaBadge deltaPct={period.delta_pct} />
        </div>
        <div className="kpi-value mono">{formatUSD(period.volume_usd)}</div>
        <div className="fin-asset-split mono">
          {assetEntries.length > 0 ? (
            assetEntries.slice(0, 3).map(([sym, val]) => (
              <span key={sym}>
                {sym} {formatUSD(val)}
              </span>
            ))
          ) : (
            <span className="text-muted">
              {ft(t, lang, 'finVsPrevPeriod')} ({formatUSD(period.prev_period_usd)})
            </span>
          )}
        </div>
      </div>

      <div className="kpi-card">
        <div className="fin-kpi-head">
          <span className="kpi-label">{ft(t, lang, 'finPaymentPerf')}</span>
          <span className="badge badge-neutral mono">
            {ft(t, lang, 'finAov')} {formatUSD(period.aov_usd)}
          </span>
        </div>
        <div className="kpi-value mono">{`${parseNum(period.success_rate_pct).toFixed(1)}%`}</div>
        <div className="kpi-sub mono">
          {ft(t, lang, 'finPaidTotal')}: {period.converted_created_orders ?? period.order_count} / {period.total_created_orders}
        </div>
      </div>

      <div className="kpi-card">
        <div className="fin-kpi-head">
          <span className="kpi-label">{ft(t, lang, 'finExceptionsOrphans')}</span>
        </div>
        {hasExceptions ? (
          <div className="fin-exc-list">
            <button
              type="button"
              className="fin-exc-row"
              onClick={() => onNavigateOrders('underpaid')}
            >
              <span className="fin-exc-label">
                <span className="fin-exc-dot fin-exc-dot-warn" />
                {ft(t, lang, 'finUnderpaid')} ({exceptions.underpaid_count})
              </span>
              <span className="mono text-warn">
                -{formatUSD(exceptions.underpaid_shortfall_usd)}
              </span>
            </button>
            <button
              type="button"
              className="fin-exc-row"
              onClick={() => onNavigateOrders('overpaid')}
            >
              <span className="fin-exc-label">
                <span className="fin-exc-dot fin-exc-dot-success" />
                {ft(t, lang, 'finOverpaid')} ({exceptions.overpaid_count})
              </span>
              <span className="mono fin-diff-pos">
                +{formatUSD(exceptions.overpaid_excess_usd)}
              </span>
            </button>
            <button
              type="button"
              className="fin-exc-row"
              onClick={onNavigateOrphans}
            >
              <span className="fin-exc-label">
                <span className="fin-exc-dot fin-exc-dot-danger" />
                {ft(t, lang, 'finOrphans')} ({exceptions.orphan_count})
              </span>
              <span className="mono text-secondary">
                {formatUSD(exceptions.orphan_volume_usd)}
              </span>
            </button>
          </div>
        ) : (
          <>
            <div className="kpi-value mono">0</div>
            <div className="kpi-sub">{ft(t, lang, 'finNoExceptions')}</div>
          </>
        )}
      </div>
    </div>
  );
}
