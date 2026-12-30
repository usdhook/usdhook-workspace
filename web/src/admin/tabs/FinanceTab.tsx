import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IconAlert } from '../../icons';
import { DashboardSkeleton, safeFetchJSON } from '../../lib/ui';
import { copyToClipboard } from '../../lib/utils';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem, Lang } from '../types';
import { FinanceBreakdownCard } from '../finance/FinanceBreakdownCard';
import { FinanceFilterBar } from '../finance/FinanceFilterBar';
import { FinanceKpiRow } from '../finance/FinanceKpiRow';
import { FinanceLedgerTable } from '../finance/FinanceLedgerTable';
import { FinanceTrendChart } from '../finance/FinanceTrendChart';
import {
  buildFinanceParams,
  FinanceFilters,
  FinanceLedgerPage,
  FinanceReport,
  ft,
} from '../finance/financeTypes';
import { FinanceWalletTotals } from '../finance/FinanceWalletTotals';
import '../finance/finance.css';

export type FinanceTabProps = {
  lang: Lang;
  t: AdminStrings;
  projects: Array<{ ID: string; Name: string }>;
  chainConfigs: ChainConfigItem[];
  copiedKey?: string;
  onCopy?: (key: string, value: string) => void;
  onSelectOrder: (orderId: string) => void;
  onNavigateOrders: (status?: string) => void;
  onNavigateOrphans: () => void;
};

const EMPTY_LEDGER: FinanceLedgerPage = { items: [], total: 0, page: 1, limit: 20 };

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function FinanceTab({
  lang,
  t,
  projects,
  chainConfigs,
  copiedKey,
  onCopy,
  onSelectOrder,
  onNavigateOrders,
  onNavigateOrphans,
}: FinanceTabProps) {
  const [filters, setFilters] = useState<FinanceFilters>({
    preset: '30d',
    from: isoDateOffset(29),
    to: isoDateOffset(0),
    tzMode: 'local',
    projectId: '',
    chain: '',
    asset: '',
    granularity: 'auto',
  });
  const [page, setPage] = useState(1);
  const limit = 20;

  const [report, setReport] = useState<FinanceReport | null>(null);
  const [ledger, setLedger] = useState<FinanceLedgerPage>(EMPTY_LEDGER);
  const [loadingReport, setLoadingReport] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [localCopied, setLocalCopied] = useState('');

  const reportSeqRef = useRef(0);
  const ledgerSeqRef = useRef(0);

  const activeCopiedKey = copiedKey !== undefined ? copiedKey : localCopied;
  const handleCopy = useCallback(
    (key: string, value: string) => {
      if (onCopy) {
        onCopy(key, value);
        return;
      }
      void copyToClipboard(value).then((ok) => {
        if (!ok) return;
        setLocalCopied(key);
        window.setTimeout(() => {
          setLocalCopied((prev) => (prev === key ? '' : prev));
        }, 1600);
      });
    },
    [onCopy]
  );

  const fetchReport = useCallback(async (f: FinanceFilters) => {
    const seq = ++reportSeqRef.current;
    setLoadingReport(true);
    setErrorMsg('');
    const qs = buildFinanceParams(f).toString();
    const res = await safeFetchJSON(`/admin/api/finance/report?${qs}`);
    if (seq !== reportSeqRef.current) return;
    setLoadingReport(false);
    if (!res.ok) {
      setErrorMsg(res.data?.error || ft(t, lang, 'finLoadFailed'));
      return;
    }
    setReport(res.data as FinanceReport);
  }, [lang, t]);

  const fetchLedger = useCallback(async (f: FinanceFilters, p: number) => {
    const seq = ++ledgerSeqRef.current;
    setLoadingLedger(true);
    const qs = buildFinanceParams(f, { page: p, limit }).toString();
    const res = await safeFetchJSON(`/admin/api/finance/ledger?${qs}`);
    if (seq !== ledgerSeqRef.current) return;
    setLoadingLedger(false);
    if (res.ok && res.data) {
      setLedger({
        items: res.data.items || [],
        total: res.data.total ?? 0,
        page: res.data.page ?? p,
        limit: res.data.limit ?? limit,
      });
    }
  }, []);

  useEffect(() => {
    void fetchReport(filters);
  }, [filters, fetchReport]);

  useEffect(() => {
    void fetchLedger(filters, page);
  }, [filters, page, fetchLedger]);

  const handleFilterChange = (patch: Partial<FinanceFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  return (
    <>
      <FinanceFilterBar
        lang={lang}
        t={t}
        filters={filters}
        projects={projects}
        chainConfigs={chainConfigs}
        onChange={handleFilterChange}
      />

      {errorMsg && (
        <div className="callout callout-danger callout-between mb-16">
          <span className="inline-flex-gap-8">
            <IconAlert size={16} />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() => {
              void fetchReport(filters);
              void fetchLedger(filters, page);
            }}
          >
            {ft(t, lang, 'finRetry')}
          </button>
        </div>
      )}

      {!report && loadingReport ? (
        <DashboardSkeleton />
      ) : (
        report && (
          <div className={loadingReport ? 'fin-loading-bar' : undefined}>
            <FinanceKpiRow
              lang={lang}
              t={t}
              report={report}
              onNavigateOrders={onNavigateOrders}
              onNavigateOrphans={onNavigateOrphans}
            />

            <div className="fin-charts-grid">
              <FinanceTrendChart
                lang={lang}
                t={t}
                series={report.series || []}
                granularity={report.granularity || 'day'}
                timezone={report.period?.timezone || 'UTC'}
              />
              <FinanceBreakdownCard
                lang={lang}
                t={t}
                breakdown={
                  report.breakdown || { by_chain: [], by_asset: [], by_project: [] }
                }
              />
            </div>

            <FinanceWalletTotals
              lang={lang}
              t={t}
              wallets={report.wallets || []}
              copiedKey={activeCopiedKey}
              onCopy={handleCopy}
            />
          </div>
        )
      )}

      <FinanceLedgerTable
        lang={lang}
        t={t}
        ledger={ledger}
        loading={loadingLedger}
        copiedKey={activeCopiedKey}
        onCopy={handleCopy}
        onPageChange={setPage}
        onSelectOrder={onSelectOrder}
      />
    </>
  );
}
