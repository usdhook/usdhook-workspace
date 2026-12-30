import React from 'react';
import { ChainAssetBadge } from '../../components/cryptoIcons';
import { EmptyState, RowActionMenu } from '../../lib/ui';
import { IconWallet } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { CatalogChain, ChainConfigItem, NavPage } from '../types';

type WalletsTabProps = {
  t: AdminStrings;
  demoMode: boolean;
  wallets: any[];
  chainCatalog: CatalogChain[];
  chainConfigs: ChainConfigItem[];
  pendingIds: Set<string>;
  projectNameById: (id: string) => string;
  setPage: (p: NavPage) => void;
  openEditChain: (c: ChainConfigItem) => void;
  toggleWallet: (w: any) => void;
  deleteWallet: (w: any) => void;
  onAddWallet: () => void;
};

export function WalletsTab({
  t,
  demoMode,
  wallets,
  chainCatalog,
  chainConfigs,
  pendingIds,
  projectNameById,
  setPage,
  openEditChain,
  toggleWallet,
  deleteWallet,
  onAddWallet,
}: WalletsTabProps) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{t.titleWallets}</h3>
          <div className="panel-subtitle">{t.walletsSub}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.thProject}</th>
              <th>{t.thChainAsset}</th>
              <th>{t.thPublicAddress}</th>
              <th>{t.thMode}</th>
              <th>{t.thStatus}</th>
              <th>{t.thActions}</th>
            </tr>
          </thead>
          <tbody>
            {wallets.map((w) => {
              const cm = chainCatalog.find((c) => c.id === w.Chain);
              const tm = cm?.tokens.find((tk) => tk.symbol === w.Asset);
              const cfg = chainConfigs.find((c) => c.chain_id === w.Chain);
              return (
                <tr key={w.ID}>
                  <td className="font-medium">{projectNameById(w.ProjectID)}</td>
                  <td>
                    <div className="wallet-chain-cell">
                      <ChainAssetBadge
                        chain={w.Chain}
                        chainLabel={cm ? `${cm.name} (${cm.token_standard})` : undefined}
                        asset={w.Asset}
                        size={17}
                        className="font-medium"
                      />
                      {tm && (
                        <span className="mono wallet-contract-sub">
                          {tm.contract_address.slice(0, 8)}...{tm.contract_address.slice(-6)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="mono text-sm">{w.Address}</td>
                  <td><span className="badge badge-neutral">{w.Mode}</span></td>
                  <td>
                    <div className="badge-row">
                      <span className={w.IsEnabled ? 'badge badge-success' : 'badge badge-danger'}>
                        {w.IsEnabled ? t.active : t.inactive}
                      </span>
                      {cm && !cm.scanner_active && (
                        <button
                          type="button"
                          className="badge badge-warn badge-clickable"
                          onClick={() => {
                            setPage('chains');
                            if (cfg) openEditChain(cfg);
                          }}
                          title={t.walletsRpcOffTip}
                        >
                          {t.walletsRpcOff}
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={demoMode || pendingIds.has(`w-${w.ID}`)}
                        onClick={() => toggleWallet(w)}
                      >
                        {w.IsEnabled ? t.inactive : t.active}
                      </button>
                      <RowActionMenu
                        ariaLabel={t.moreActions}
                        items={[
                          {
                            id: 'delete',
                            label: t.delete,
                            danger: true,
                            disabled: demoMode,
                            onClick: () => deleteWallet(w),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
            {wallets.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    icon={<IconWallet size={20} />}
                    title={t.walletsEmptyTitle}
                    description={t.walletsEmptyDesc}
                    action={!demoMode ? { label: t.ctaAddWallet, onClick: onAddWallet } : undefined}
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
