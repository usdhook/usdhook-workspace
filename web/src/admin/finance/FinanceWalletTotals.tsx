import React from 'react';
import { ChainDot, IconCheck, IconCopy, IconWallet } from '../../icons';
import { EmptyState } from '../../lib/ui';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';
import {
  FinanceWalletTotal,
  formatPaidTime,
  formatUSD,
  ft,
  truncateMiddle,
} from './financeTypes';

type FinanceWalletTotalsProps = {
  lang: Lang;
  t: AdminStrings;
  wallets: FinanceWalletTotal[];
  copiedKey: string;
  onCopy: (key: string, value: string) => void;
};

export function FinanceWalletTotals({
  lang,
  t,
  wallets,
  copiedKey,
  onCopy,
}: FinanceWalletTotalsProps) {
  return (
    <div className="panel">
      <div className="panel-header panel-header-wrap">
        <div>
          <h3 className="panel-title">{ft(t, lang, 'finWalletsTitle')}</h3>
          <div className="panel-subtitle">{ft(t, lang, 'finWalletsSub')}</div>
        </div>
        <span className="badge badge-neutral">
          {ft(t, lang, 'finWalletsCount').replace('{n}', String(wallets.length))}
        </span>
      </div>

      {wallets.length === 0 ? (
        <EmptyState
          icon={<IconWallet size={20} />}
          title={ft(t, lang, 'finWalletsEmptyTitle')}
          description={ft(t, lang, 'finWalletsEmptyDesc')}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.thChainAsset}</th>
                <th>{ft(t, lang, 'finThWalletAddr')}</th>
                <th>{ft(t, lang, 'finThPeriodVol')}</th>
                <th>{ft(t, lang, 'finThOrderCount')}</th>
                <th>{ft(t, lang, 'finThLastPaid')}</th>
              </tr>
            </thead>
            <tbody>
              {wallets.map((w) => {
                const copyId = `fin-wallet-${w.chain}-${w.asset}-${w.receive_address}`;
                const isCopied = copiedKey === copyId;
                return (
                  <tr key={copyId}>
                    <td>
                      <span className="inline-flex-gap-6">
                        <ChainDot chain={w.chain} />
                        <span className="font-medium">
                          {w.chain.toUpperCase()} / {w.asset}
                        </span>
                      </span>
                    </td>
                    <td>
                      <span className="fin-copy-cell">
                        <span className="mono text-sm" title={w.receive_address}>
                          {truncateMiddle(w.receive_address, 8, 6)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs btn-icon-xs"
                          onClick={() => onCopy(copyId, w.receive_address)}
                          title={isCopied ? ft(t, lang, 'finCopied') : ft(t, lang, 'finCopy')}
                          aria-label={ft(t, lang, 'finCopy')}
                        >
                          {isCopied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                        </button>
                      </span>
                    </td>
                    <td className="mono font-semibold">{formatUSD(w.volume_usd)}</td>
                    <td className="mono">{w.order_count}</td>
                    <td className="mono text-sm text-secondary">
                      {formatPaidTime(w.last_paid_at, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
