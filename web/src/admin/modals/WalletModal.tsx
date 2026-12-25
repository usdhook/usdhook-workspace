import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../lib/ui';
import { safeHttpUrl } from '../../lib/utils';
import { IconAlert, IconExternal } from '../../icons';
import { detectAddressFamily } from '../helpers';
import type { AdminStrings } from '../i18n';
import type { CatalogChain } from '../types';

export type WalletBatchTarget = { chain: string; asset: string };

export function AddWalletModal({
  t,
  projects,
  chainCatalog,
  existingWallets,
  walletProjID,
  setWalletProjID,
  walletAddr,
  setWalletAddr,
  walletChain,
  handleWalletChainChange,
  onClose,
  onSubmitBatch,
}: {
  t: AdminStrings;
  projects: any[];
  chainCatalog: CatalogChain[];
  existingWallets: any[];
  walletProjID: string;
  setWalletProjID: (v: string) => void;
  walletAddr: string;
  setWalletAddr: (v: string) => void;
  walletChain: string;
  handleWalletChainChange: (chain: string) => void;
  onClose: () => void;
  onSubmitBatch: (targets: WalletBatchTarget[]) => Promise<void> | void;
}) {
  const addrInfo = detectAddressFamily(walletAddr);
  const [selectedChains, setSelectedChains] = useState<string[]>(() => (walletChain ? [walletChain] : []));
  const [selectedAssets, setSelectedAssets] = useState<string[]>(['USDT', 'USDC', 'USDT0']);
  const [submitting, setSubmitting] = useState(false);

  const matchingChains = useMemo(
    () => (addrInfo.family ? chainCatalog.filter((c) => c.family === addrInfo.family) : chainCatalog),
    [chainCatalog, addrInfo.family],
  );

  useEffect(() => {
    if (!addrInfo.family) return;
    const famChains = chainCatalog.filter((c) => c.family === addrInfo.family);
    const activeFam = famChains.filter((c) => c.scanner_active);
    const defaults = activeFam.length > 0 ? activeFam : famChains.slice(0, 1);
    const nextChainIDs = defaults.map((c) => c.id);
    setSelectedChains(nextChainIDs);
    if (nextChainIDs[0] && nextChainIDs[0] !== walletChain) {
      handleWalletChainChange(nextChainIDs[0]);
    }
    const syms = Array.from(new Set(defaults.flatMap((c) => (c.tokens || []).map((tk) => tk.symbol))));
    if (syms.length > 0) setSelectedAssets(syms);
  }, [addrInfo.family, chainCatalog]);

  const activeChainMetas = useMemo(
    () => matchingChains.filter((c) => selectedChains.includes(c.id)),
    [matchingChains, selectedChains],
  );

  const candidateAssets = useMemo(
    () => Array.from(new Set(activeChainMetas.flatMap((c) => (c.tokens || []).map((tk) => tk.symbol)))),
    [activeChainMetas],
  );

  const targets = useMemo<WalletBatchTarget[]>(() => {
    const assetSet = new Set(selectedAssets);
    const out: WalletBatchTarget[] = [];
    for (const c of activeChainMetas) {
      for (const tk of c.tokens || []) {
        if (assetSet.has(tk.symbol)) out.push({ chain: c.id, asset: tk.symbol });
      }
    }
    return out;
  }, [activeChainMetas, selectedAssets]);

  const existingSet = useMemo(() => {
    const set = new Set<string>();
    const raw = walletAddr.trim();
    if (!raw || !addrInfo.family) return set;
    const norm = addrInfo.family === 'evm' ? raw.toLowerCase() : raw;
    for (const w of existingWallets || []) {
      const wa = String(w.Address || '');
      const cmp = addrInfo.family === 'evm' ? wa.toLowerCase() : wa;
      if (cmp === norm) set.add(`${w.Chain}:${w.Asset}`);
    }
    return set;
  }, [existingWallets, walletAddr, addrInfo.family]);

  const toggleChain = (chainID: string) => {
    setSelectedChains((prev) => {
      const next = prev.includes(chainID) ? prev.filter((id) => id !== chainID) : [...prev, chainID];
      const nextMetas = matchingChains.filter((c) => next.includes(c.id));
      const syms = Array.from(new Set(nextMetas.flatMap((c) => (c.tokens || []).map((tk) => tk.symbol))));
      setSelectedAssets((prevAssets) => {
        const kept = prevAssets.filter((s) => syms.includes(s));
        return kept.length > 0 ? kept : syms;
      });
      return next;
    });
  };

  const selectAllEvm = () => {
    const evmChains = matchingChains.filter((c) => c.family === 'evm');
    setSelectedChains(evmChains.map((c) => c.id));
    setSelectedAssets(Array.from(new Set(evmChains.flatMap((c) => (c.tokens || []).map((tk) => tk.symbol)))));
  };

  const toggleAsset = (sym: string) => {
    setSelectedAssets((prev) => (prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]));
  };

  const singleTokenMeta = useMemo(() => {
    if (targets.length !== 1) return null;
    const cm = chainCatalog.find((c) => c.id === targets[0].chain);
    return cm?.tokens?.find((tk) => tk.symbol === targets[0].asset) || null;
  }, [targets, chainCatalog]);

  const inactiveSelected = activeChainMetas.filter((c) => !c.scanner_active);
  const canSubmit = Boolean(walletProjID) && addrInfo.valid && Boolean(walletAddr.trim()) && targets.length > 0 && !submitting;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmitBatch(targets);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={t.ctaAddWallet}
      onClose={onClose}
      onSubmit={canSubmit ? handleConfirm : undefined}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" disabled={!canSubmit} onClick={handleConfirm}>
            {targets.length > 1
              ? t.modalWalletBatchConfirm.replace('{n}', String(targets.length))
              : t.confirm}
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
          onChange={(e) => setWalletAddr(e.target.value)}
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

      <div className="field">
        <div className="wallet-picker-head">
          <label>{t.modalWalletChain}</label>
          {addrInfo.family === 'evm' && matchingChains.length > 1 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={selectAllEvm}>
              {t.modalWalletSelectAllEvm.replace('{n}', String(matchingChains.length))}
            </button>
          )}
        </div>
        <div className="wallet-chip-grid">
          {matchingChains.map((c) => {
            const checked = selectedChains.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className={`wallet-pick-chip ${checked ? 'selected' : ''}`}
                onClick={() => toggleChain(c.id)}
              >
                <span className="wallet-pick-title">
                  {c.name}{!c.scanner_active ? t.modalWalletRpcOffTag : ''}
                </span>
                <span className="wallet-pick-meta">
                  {(c.tokens || []).map((tk) => tk.symbol).join(' / ')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <label>{t.modalWalletAsset}</label>
        <div className="wallet-asset-row">
          {candidateAssets.map((sym) => (
            <button
              key={sym}
              type="button"
              className={`wallet-asset-pill ${selectedAssets.includes(sym) ? 'selected' : ''}`}
              onClick={() => toggleAsset(sym)}
            >
              <span className="mono">{sym}</span>
            </button>
          ))}
        </div>
      </div>

      {targets.length > 1 && (
        <div className="wallet-batch-preview">
          <div className="wallet-batch-label">
            {t.modalWalletBatchPreview.replace('{n}', String(targets.length))}
          </div>
          <div className="wallet-batch-tags">
            {targets.map((tg) => {
              const key = `${tg.chain}:${tg.asset}`;
              const dup = existingSet.has(key);
              return (
                <span key={key} className={`wallet-batch-tag ${dup ? 'dup' : ''}`}>
                  {tg.chain} · <span className="mono">{tg.asset}</span>
                  {dup && <span className="wallet-batch-dup">{t.modalWalletExistingTag}</span>}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {singleTokenMeta && (
        <div className="copy-field">
          <div className="min-w-0">
            <div className="copy-field-label">
              {t.modalWalletContract} ({singleTokenMeta.symbol} · {singleTokenMeta.decimals} decimals)
            </div>
            <div className="copy-field-val mono text-xs">{singleTokenMeta.contract_address}</div>
          </div>
          {safeHttpUrl(singleTokenMeta.explorer_token_url) && (
            <a
              href={safeHttpUrl(singleTokenMeta.explorer_token_url)}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm btn-icon-compact"
            >
              <IconExternal size={13} />
            </a>
          )}
        </div>
      )}

      {inactiveSelected.length > 0 && (
        <div className="callout callout-warn">
          <IconAlert size={15} />
          <span>{t.modalWalletRpcWarn.replace('{name}', inactiveSelected.map((c) => c.name).join(', '))}</span>
        </div>
      )}
    </Modal>
  );
}
