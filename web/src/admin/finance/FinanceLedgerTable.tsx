import React from 'react';
import { ChainDot, IconCheck, IconCopy, IconReceipt } from '../../icons';
import { EmptyState, StatusBadge } from '../../lib/ui';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';
import {
  FinanceLedgerPage,
  formatPaidTime,
  ft,
  parseNum,
  truncateMiddle,
} from './financeTypes';

type FinanceLedgerTableProps = {
  lang: Lang;
  t: AdminStrings;
  ledger: FinanceLedgerPage;
  loading: boolean;
  copiedKey: string;
  onCopy: (key: string, value: string) => void;
  onPageChange: (nextPage: number) => void;
  onSelectOrder: (orderId: string) => void;
};

export function FinanceLedgerTable({
  lang,
  t,
  ledger,
  loading,
  copiedKey,
  onCopy,
  onPageChange,
  onSelectOrder,
}: FinanceLedgerTableProps) {
  const { items, total, page, limit } = ledger;
  const start = total > 0 ? (page - 1) * limit + 1 : 0;
  const end = total > 0 ? Math.min((page - 1) * limit + items.length, total) : 0;
  const hasPrev = page > 1;
  const hasNext = page * limit < total;

  return (
    <div className={`panel${loading ? ' fin-loading-bar' : ''}`}>
      <div className="panel-header panel-header-wrap">
        <div>
          <h3 className="panel-title">
            {ft(t, lang, 'finLedgerTitle')} ({total})
          </h3>
          <div className="panel-subtitle">{ft(t, lang, 'finLedgerSub')}</div>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<IconReceipt size={20} />}
          title={ft(t, lang, 'finLedgerEmptyTitle')}
          description={ft(t, lang, 'finLedgerEmptyDesc')}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.thOrderId}</th>
                <th>{t.thProject}</th>
                <th>{t.thChainAsset}</th>
                <th>{ft(t, lang, 'finThExpectedPaid')}</th>
                <th>{ft(t, lang, 'finThDiff')}</th>
                <th>{t.thStatus}</th>
                <th>{t.thTxHash}</th>
                <th>{ft(t, lang, 'finThPaidAt')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const diffNum = parseNum(row.diff_amount);
                const diffCls =
                  diffNum > 0 ? 'fin-diff-pos' : diffNum < 0 ? 'fin-diff-neg' : 'text-muted';
                const diffText =
                  diffNum > 0
                    ? `+${row.diff_amount}`
                    : diffNum < 0
                      ? row.diff_amount
                      : '0';
                const txCopyKey = `fin-tx-${row.order_id}`;
                const txCopied = copiedKey === txCopyKey;

                return (
                  <tr
                    key={row.order_id}
                    className="row-clickable"
                    onClick={() => onSelectOrder(row.order_id)}
                  >
                    <td>
                      <div className="mono text-sm">{row.order_id}</div>
                      {row.merchant_order_id && (
                        <div className="text-xs text-muted">{row.merchant_order_id}</div>
                      )}
                    </td>
                    <td className="font-medium">{row.project_name || row.project_id}</td>
                    <td>
                      <span className="inline-flex-gap-6">
                        <ChainDot chain={row.chain} />
                        <span>
                          {row.chain.toUpperCase()} / {row.asset}
                        </span>
                      </span>
                    </td>
                    <td className="mono text-sm">
                      <div>{row.expected_amount}</div>
                      <div className="font-semibold">{row.paid_amount}</div>
                    </td>
                    <td className={`mono text-sm ${diffCls}`}>{diffText}</td>
                    <td>
                      <StatusBadge status={row.status} lang={lang} />
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {row.tx_hash ? (
                        <span className="fin-copy-cell">
                          <span className="mono text-sm" title={row.tx_hash}>
                            {truncateMiddle(row.tx_hash, 6, 5)}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs btn-icon-xs"
                            onClick={() => onCopy(txCopyKey, row.tx_hash)}
                            title={txCopied ? ft(t, lang, 'finCopied') : ft(t, lang, 'finCopy')}
                            aria-label={ft(t, lang, 'finCopy')}
                          >
                            {txCopied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                          </button>
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="mono text-sm text-secondary">
                      {formatPaidTime(row.paid_at, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="orders-pagination">
        <span className="pagination-summary">
          {total > 0 ? `${start} – ${end} / ${total}` : '0 / 0'}
        </span>
        <div className="flex-gap-8">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!hasPrev || loading}
            onClick={() => onPageChange(page - 1)}
          >
            {t.prevPage}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!hasNext || loading}
            onClick={() => onPageChange(page + 1)}
          >
            {t.nextPage}
          </button>
        </div>
      </div>
    </div>
  );
}
