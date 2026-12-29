import React from 'react';
import { Modal } from '../../lib/ui';
import { IconExternal } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { CatalogChain } from '../types';

export function TestOrderModal({
  t,
  projects,
  chainCatalog,
  testProjID,
  setTestProjID,
  testAmount,
  setTestAmount,
  testChain,
  handleTestChainChange,
  testAsset,
  setTestAsset,
  selectedTestChainMeta,
  testCheckoutURL,
  busy = false,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  projects: any[];
  chainCatalog: CatalogChain[];
  testProjID: string;
  setTestProjID: (v: string) => void;
  testAmount: string;
  setTestAmount: (v: string) => void;
  testChain: string;
  handleTestChainChange: (chain: string) => void;
  testAsset: string;
  setTestAsset: (v: string) => void;
  selectedTestChainMeta: CatalogChain | null;
  testCheckoutURL: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.ctaTestOrder}
      onClose={onClose}
      onSubmit={busy ? undefined : onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t.close}</button>
          <button className="btn btn-primary" onClick={onSubmit} disabled={busy}>{t.confirm}</button>
        </>
      }
    >
      <div className="field">
        <label>{t.thProject}</label>
        <select className="select" value={testProjID} onChange={(e) => setTestProjID(e.target.value)}>
          <option value="">{t.modalSelectPlaceholder}</option>
          {projects.map((p) => (
            <option key={p.ID} value={p.ID}>{p.Name}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>{t.modalTestAmount}</label>
        <input className="input mono" value={testAmount} onChange={(e) => setTestAmount(e.target.value)} placeholder="19.90" />
      </div>
      <div className="form-grid-2">
        <div className="field">
          <label>{t.modalTestChain}</label>
          <select className="select" value={testChain} onChange={(e) => handleTestChainChange(e.target.value)}>
            <option value="">{t.modalTestPayerSelects}</option>
            {chainCatalog
              .filter((c) => c.scanner_active)
              .map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.token_standard})</option>
              ))}
          </select>
        </div>
        <div className="field">
          <label>{t.modalWalletAsset}</label>
          <select className="select" value={testAsset} onChange={(e) => setTestAsset(e.target.value)} disabled={!testChain}>
            {(selectedTestChainMeta?.tokens || [{ symbol: 'USDT' }, { symbol: 'USDC' }]).map((tk) => (
              <option key={tk.symbol} value={tk.symbol}>{tk.symbol}</option>
            ))}
          </select>
        </div>
      </div>
      {testCheckoutURL && (
        <div className="callout callout-success callout-between">
          <span>{t.modalTestReady}</span>
          <a href={testCheckoutURL} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm btn-no-underline">
            {t.openCheckout} <IconExternal size={12} />
          </a>
        </div>
      )}
    </Modal>
  );
}
