import React from 'react';
import { EmptyState } from '../../lib/ui';
import { ChainDot, IconCheck } from '../../icons';
import type { AdminStrings } from '../i18n';

type OrphansTabProps = {
  t: AdminStrings;
  orphans: any[];
  orders: any[];
  bindOrderIDs: Record<string, string>;
  setBindOrderIDs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  pendingIds: Set<string>;
  bindOrphan: (txID: string) => void;
};

export function OrphansTab({
  t,
  orphans,
  orders,
  bindOrderIDs,
  setBindOrderIDs,
  pendingIds,
  bindOrphan,
}: OrphansTabProps) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{t.titleOrphans} ({orphans.length})</h3>
          <div className="panel-subtitle">{t.orphansSub}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.thTxHash}</th>
              <th>{t.thChainAsset}</th>
              <th>{t.thAmount}</th>
              <th>{t.thBindOrder}</th>
            </tr>
          </thead>
          <tbody>
            {orphans.map((tx) => {
              const txAmt = parseFloat(tx.Amount || '0') || 0;
              const candidates = orders
                .filter(
                  (o) =>
                    o.Status !== 'paid' &&
                    o.Status !== 'overpaid' &&
                    o.Status !== 'cancelled' &&
                    (!o.Chain || o.Chain === tx.Chain) &&
                    (!o.Asset || o.Asset === tx.Asset)
                )
                .map((o) => {
                  const exp = parseFloat(o.ExpectedAmount || o.FiatAmount || '0') || 0;
                  const diff = txAmt - exp;
                  return { order: o, diff, absDiff: Math.abs(diff) };
                })
                .sort((a, b) => a.absDiff - b.absDiff);

              return (
                <tr key={tx.ID}>
                  <td className="mono cell-truncate-260" title={tx.TxHash}>
                    {tx.TxHash}
                  </td>
                  <td>
                    <span className="inline-flex-gap-6">
                      <ChainDot chain={tx.Chain} /> {tx.Chain.toUpperCase()} / {tx.Asset}
                    </span>
                  </td>
                  <td className="mono font-semibold">{tx.Amount}</td>
                  <td>
                    <div className="orphan-bind-row">
                      {candidates.length > 0 && (
                        <select
                          className="select compact-field orphan-select"
                          value={candidates.some((c) => c.order.ID === bindOrderIDs[tx.ID]) ? bindOrderIDs[tx.ID] : ''}
                          onChange={(e) => setBindOrderIDs({ ...bindOrderIDs, [tx.ID]: e.target.value })}
                        >
                          <option value="">{t.orphansPickOrder}</option>
                          {candidates.map(({ order: c, diff }, idx) => {
                            const diffStr = `${diff >= 0 ? '+' : ''}${diff.toFixed(4)}`;
                            return (
                              <option key={c.ID} value={c.ID}>
                                {idx === 0 ? t.orphansBestTag : ''}
                                {c.MerchantOrderID} ({c.ExpectedAmount || c.FiatAmount} · Δ{diffStr})
                              </option>
                            );
                          })}
                        </select>
                      )}
                      <input
                        className="input mono orphan-input"
                        placeholder="ord_..."
                        value={bindOrderIDs[tx.ID] || ''}
                        onChange={(e) => setBindOrderIDs({ ...bindOrderIDs, [tx.ID]: e.target.value })}
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={pendingIds.has(`bind-${tx.ID}`)}
                        onClick={() => bindOrphan(tx.ID)}
                      >
                        {t.bind}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {orphans.length === 0 && (
              <tr>
                <td colSpan={4}>
                  <EmptyState
                    icon={<IconCheck size={20} />}
                    title={t.orphansEmptyTitle}
                    description={t.orphansEmptyDesc}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
