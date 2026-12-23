import React from 'react';
import { Modal } from '../../lib/ui';
import { safeHttpUrl } from '../../lib/utils';
import { IconAlert, IconExternal } from '../../icons';
import { detectAddressFamily } from '../helpers';
import type { AdminStrings } from '../i18n';
import type { CatalogChain, CatalogToken } from '../types';

export function AddWalletModal({
  t,
  projects,
  chainCatalog,
  walletProjID,
  setWalletProjID,
  walletAddr,
  setWalletAddr,
  walletChain,
  handleWalletChainChange,
  walletAsset,
  setWalletAsset,
  selectedWalletChainMeta,
  selectedWalletTokenMeta,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  projects: any[];
  chainCatalog: CatalogChain[];
  walletProjID: string;
  setWalletProjID: (v: string) => void;
  walletAddr: string;
  setWalletAddr: (v: string) => void;
  walletChain: string;
  handleWalletChainChange: (chain: string) => void;
  walletAsset: string;
  setWalletAsset: (v: string) => void;
  selectedWalletChainMeta: CatalogChain | null;
  selectedWalletTokenMeta: CatalogToken | null;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const addrInfo = detectAddressFamily(walletAddr);
  const handleAddrInput = (val: string) => {
    setWalletAddr(val);
    const det = detectAddressFamily(val);
    if (det.family === 'tron' && walletChain !== 'tron') {
      if (chainCatalog.some((c) => c.id === 'tron')) handleWalletChainChange('tron');
    } else if (det.family === 'solana' && walletChain !== 'solana') {
      if (chainCatalog.some((c) => c.id === 'solana')) handleWalletChainChange('solana');
    } else if (det.family === 'evm' && selectedWalletChainMeta && selectedWalletChainMeta.family !== 'evm') {
      const firstEvm =
        chainCatalog.find((c) => c.family === 'evm' && c.scanner_active) ||
        chainCatalog.find((c) => c.family === 'evm');
      if (firstEvm) handleWalletChainChange(firstEvm.id);
    }
  };

  return (
    <Modal
      title={t.ctaAddWallet}
      onClose={onClose}
      onSubmit={addrInfo.valid && walletAddr.trim() ? onSubmit : undefined}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" disabled={!addrInfo.valid || !walletAddr.trim()} onClick={onSubmit}>
            {t.confirm}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{t.thProject}</label>
        <select className="select" value={walletProjID} onChange={(e) => setWalletProjID(e.target.value)}>
          <option value="">{t.modalSelectPlaceholder}</option>
          {projects.map((p) => (
            <option key={p.ID} value={p.ID}>{p.Name} ({p.APIKey})</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>{t.modalWalletAddrLabel}</label>
        <input
          className="input mono"
          value={walletAddr}
          onChange={(e) => handleAddrInput(e.target.value)}
          placeholder="Tron (T...), EVM (0x...), or Solana (Base58)"
        />
        {walletAddr.trim() && (
          <div className={addrInfo.valid ? 'field-hint-success' : 'field-hint-danger'}>
            {addrInfo.valid && addrInfo.family
              ? t.modalWalletAddrValid.replace('{family}', addrInfo.family.toUpperCase())
              : t.modalWalletAddrInvalid}
          </div>
        )}
      </div>
      <div className="form-grid-2">
        <div className="field">
          <label>{t.modalWalletChain}</label>
          <select className="select" value={walletChain} onChange={(e) => handleWalletChainChange(e.target.value)}>
            {chainCatalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.token_standard}){!c.scanner_active ? t.modalWalletRpcOffTag : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>{t.modalWalletAsset}</label>
          <select className="select" value={walletAsset} onChange={(e) => setWalletAsset(e.target.value)}>
            {(selectedWalletChainMeta?.tokens || [{ symbol: 'USDT' }, { symbol: 'USDC' }]).map((tk) => (
              <option key={tk.symbol} value={tk.symbol}>{tk.symbol}</option>
            ))}
          </select>
        </div>
      </div>
      {selectedWalletTokenMeta && (
        <div className="copy-field">
          <div className="min-w-0">
            <div className="copy-field-label">
              {t.modalWalletContract} ({selectedWalletTokenMeta.symbol} · {selectedWalletTokenMeta.decimals} decimals)
            </div>
            <div className="copy-field-val mono text-xs">{selectedWalletTokenMeta.contract_address}</div>
          </div>
          {safeHttpUrl(selectedWalletTokenMeta.explorer_token_url) && (
            <a
              href={safeHttpUrl(selectedWalletTokenMeta.explorer_token_url)}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm btn-icon-compact"
            >
              <IconExternal size={13} />
            </a>
          )}
        </div>
      )}
      {selectedWalletChainMeta && !selectedWalletChainMeta.scanner_active && (
        <div className="callout callout-warn">
          <IconAlert size={15} />
          <span>{t.modalWalletRpcWarn.replace('{name}', selectedWalletChainMeta.name)}</span>
        </div>
      )}
    </Modal>
  );
}
