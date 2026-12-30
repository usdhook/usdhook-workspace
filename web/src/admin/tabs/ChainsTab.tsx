import React from 'react';
import { AssetIcon, ChainIcon } from '../../components/cryptoIcons';
import { EmptyState, RowActionMenu } from '../../lib/ui';
import { safeHttpUrl } from '../../lib/utils';
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconExternal,
} from '../../icons';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem, ChainConfigToken } from '../types';

type ChainsTabProps = {
  t: AdminStrings;
  demoMode: boolean;
  chainConfigs: ChainConfigItem[];
  expandedChains: Record<string, boolean>;
  setExpandedChains: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  pendingIds: Set<string>;
  copiedKey: string;
  copyVal: (key: string, val: string) => void;
  runTestChainRPC: (chainID: string) => void;
  openEditChain: (c: ChainConfigItem) => void;
  openAddToken: (c: ChainConfigItem) => void;
  toggleChainEnabled: (c: ChainConfigItem) => void;
  toggleTokenEnabled: (tk: ChainConfigToken) => void;
  deleteToken: (tk: ChainConfigToken) => void;
};

export function ChainsTab({
  t,
  demoMode,
  chainConfigs,
  expandedChains,
  setExpandedChains,
  pendingIds,
  copiedKey,
  copyVal,
  runTestChainRPC,
  openEditChain,
  openAddToken,
  toggleChainEnabled,
  toggleTokenEnabled,
  deleteToken,
}: ChainsTabProps) {
  return (
    <div className="stack-14">
      <div className="callout callout-warn">
        <IconAlert size={15} />
        <span>{t.chainsHotReloadHint}</span>
      </div>
      {chainConfigs.map((c) => {
        const isExpanded = expandedChains[c.chain_id] ?? c.scanner_active;
        return (
          <div className="panel panel-flush" key={c.chain_id}>
            <div className="panel-header panel-header-wrap">
              <button
                type="button"
                className="chain-panel-trigger"
                onClick={() => setExpandedChains((prev) => ({ ...prev, [c.chain_id]: !isExpanded }))}
                aria-expanded={isExpanded}
              >
                <span className="chain-chevron">
                  {isExpanded ? <IconChevronDown size={15} /> : <IconChevronRight size={15} />}
                </span>
                <ChainIcon chain={c.chain_id} size={20} />
                <div className="min-w-0">
                  <div className="chain-title-row">
                    <h3 className="panel-title">{c.name}</h3>
                    <span className="badge badge-neutral mono">{c.token_standard}</span>
                    {c.evm_chain_id ? <span className="badge badge-neutral mono">ChainID {c.evm_chain_id}</span> : null}
                    <span className={c.scanner_active ? 'badge badge-success' : 'badge badge-neutral'}>
                      {c.scanner_active ? t.chainsScannerLive : t.chainsDisabled}
                    </span>
                    <span className="text-xs text-muted">
                      {t.chainsTokensCount.replace('{n}', String(c.tokens.length))}
                    </span>
                  </div>
                  <div className="panel-subtitle mono chain-rpc-sub">
                    RPC: {c.rpc_urls.length > 0 ? c.rpc_urls[0] : t.chainsRpcNotSet}
                    {c.rpc_urls.length > 1 ? ` (+${c.rpc_urls.length - 1})` : ''}
                    {' · '}
                    {t.chainsConfsLabel.replace('{n}', String(c.required_confirmations))}
                    {c.family === 'tron' && c.has_api_key ? ' · API Key ✓' : ''}
                  </div>
                </div>
              </button>
              <div className="row-actions">
                <button className="btn btn-secondary btn-sm" disabled={demoMode} onClick={() => openEditChain(c)}>
                  {t.chainsConfigure}
                </button>
                <button
                  className={`btn btn-sm ${c.is_enabled ? 'btn-danger' : 'btn-primary'}`}
                  disabled={demoMode || pendingIds.has(`ch-${c.chain_id}`)}
                  onClick={() => toggleChainEnabled(c)}
                >
                  {c.is_enabled ? t.inactive : t.active}
                </button>
                <RowActionMenu
                  ariaLabel={t.moreActions}
                  items={[
                    {
                      id: 'test-rpc',
                      label: t.chainsTestRpc,
                      disabled: pendingIds.has(`rpc-${c.chain_id}`) || c.rpc_urls.length === 0,
                      onClick: () => runTestChainRPC(c.chain_id),
                    },
                    {
                      id: 'add-token',
                      label: t.chainsAddToken,
                      disabled: demoMode,
                      onClick: () => openAddToken(c),
                    },
                  ]}
                />
              </div>
            </div>
            {isExpanded && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t.thSymbol}</th>
                      <th>{t.thContractAddress}</th>
                      <th>{t.thDecimals}</th>
                      <th>{t.thStatus}</th>
                      <th>{t.thActions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.tokens.map((tk) => (
                      <tr key={tk.id}>
                        <td className="font-semibold">
                          <span className="crypto-inline">
                            <AssetIcon asset={tk.symbol} size={16} />
                            <span>{tk.symbol}</span>
                            {tk.aliases && tk.aliases.length > 0 && (
                              <span className="token-aliases">({tk.aliases.join(', ')})</span>
                            )}
                          </span>
                        </td>
                        <td>
                          <div className="inline-flex-gap-6">
                            <span className="mono text-sm">{tk.contract_address}</span>
                            <button className="btn btn-ghost btn-sm btn-icon-xs" onClick={() => copyVal(tk.id, tk.contract_address)}>
                              {copiedKey === tk.id ? <IconCheck size={12} /> : <IconCopy size={12} />}
                            </button>
                            {safeHttpUrl(tk.explorer_token_url) && (
                              <a
                                href={safeHttpUrl(tk.explorer_token_url)}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-ghost btn-sm btn-icon-xs btn-no-underline"
                              >
                                <IconExternal size={12} />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="mono">{tk.decimals}</td>
                        <td>
                          <span className={tk.is_enabled ? 'badge badge-success' : 'badge badge-neutral'}>
                            {tk.is_enabled ? t.active : t.inactive}
                          </span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              className="btn btn-secondary btn-sm"
                              disabled={demoMode || pendingIds.has(`tk-${tk.id}`)}
                              onClick={() => toggleTokenEnabled(tk)}
                            >
                              {tk.is_enabled ? t.inactive : t.active}
                            </button>
                            <RowActionMenu
                              ariaLabel={t.moreActions}
                              items={[
                                {
                                  id: 'delete-token',
                                  label: t.delete,
                                  danger: true,
                                  disabled: demoMode,
                                  onClick: () => deleteToken(tk),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {c.tokens.length === 0 && (
                      <tr>
                        <td colSpan={5}>
                          <EmptyState
                            title={t.chainsNoTokensTitle}
                            action={!demoMode ? { label: t.chainsAddToken, onClick: () => openAddToken(c) } : undefined}
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
