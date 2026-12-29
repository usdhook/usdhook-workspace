import React from 'react';
import { Modal } from '../../lib/ui';
import type { AdminStrings } from '../i18n';

export function AddChainModal({
  t,
  newChainID,
  setNewChainID,
  newChainName,
  setNewChainName,
  newChainEVMID,
  setNewChainEVMID,
  newChainStd,
  setNewChainStd,
  newChainConfs,
  setNewChainConfs,
  newChainRPCs,
  setNewChainRPCs,
  newChainTxExp,
  setNewChainTxExp,
  newChainTokExp,
  setNewChainTokExp,
  newChainEnabled,
  setNewChainEnabled,
  busy = false,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  newChainID: string;
  setNewChainID: (v: string) => void;
  newChainName: string;
  setNewChainName: (v: string) => void;
  newChainEVMID: string;
  setNewChainEVMID: (v: string) => void;
  newChainStd: string;
  setNewChainStd: (v: string) => void;
  newChainConfs: string;
  setNewChainConfs: (v: string) => void;
  newChainRPCs: string;
  setNewChainRPCs: (v: string) => void;
  newChainTxExp: string;
  setNewChainTxExp: (v: string) => void;
  newChainTokExp: string;
  setNewChainTokExp: (v: string) => void;
  newChainEnabled: boolean;
  setNewChainEnabled: (v: boolean) => void;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.modalAddChainTitle}
      onClose={onClose}
      onSubmit={busy ? undefined : onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={onSubmit} disabled={busy}>{t.confirm}</button>
        </>
      }
    >
      <div className="form-grid-2">
        <div className="field">
          <label>{t.modalAddChainId}</label>
          <input className="input mono" value={newChainID} onChange={(e) => setNewChainID(e.target.value)} placeholder="optimism" />
        </div>
        <div className="field">
          <label>{t.modalAddChainName}</label>
          <input className="input" value={newChainName} onChange={(e) => setNewChainName(e.target.value)} placeholder="OP Mainnet" />
        </div>
      </div>
      <div className="form-grid-3">
        <div className="field">
          <label>EVM Chain ID</label>
          <input className="input mono" type="number" value={newChainEVMID} onChange={(e) => setNewChainEVMID(e.target.value)} placeholder="10" />
        </div>
        <div className="field">
          <label>{t.modalAddChainStd}</label>
          <input className="input mono" value={newChainStd} onChange={(e) => setNewChainStd(e.target.value)} placeholder="ERC-20" />
        </div>
        <div className="field">
          <label>{t.modalAddChainConfs}</label>
          <input className="input mono" type="number" value={newChainConfs} onChange={(e) => setNewChainConfs(e.target.value)} placeholder="20" />
        </div>
      </div>
      <div className="field">
        <label>{t.modalAddChainRpcs}</label>
        <textarea
          className="input mono input-textarea"
          rows={2}
          value={newChainRPCs}
          onChange={(e) => setNewChainRPCs(e.target.value)}
          placeholder="https://mainnet.optimism.io"
        />
      </div>
      <div className="form-grid-2">
        <div className="field">
          <label>{t.modalAddChainTxExp}</label>
          <input className="input mono" value={newChainTxExp} onChange={(e) => setNewChainTxExp(e.target.value)} placeholder="https://optimistic.etherscan.io/tx/" />
        </div>
        <div className="field">
          <label>{t.modalAddChainTokExp}</label>
          <input className="input mono" value={newChainTokExp} onChange={(e) => setNewChainTokExp(e.target.value)} placeholder="https://optimistic.etherscan.io/token/" />
        </div>
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={newChainEnabled} onChange={(e) => setNewChainEnabled(e.target.checked)} />
        <span>{t.modalAddChainEnable}</span>
      </label>
    </Modal>
  );
}
