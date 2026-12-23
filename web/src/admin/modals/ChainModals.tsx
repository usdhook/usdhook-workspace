import React from 'react';
import { CollapsibleSection, Modal } from '../../lib/ui';
import { IconAlert, IconCheck } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem } from '../types';
import { parseRPCList } from '../useAdminController';

export function EditChainModal({
  t,
  editChain,
  editChainRPCs,
  setEditChainRPCs,
  editChainAPIKey,
  setEditChainAPIKey,
  editChainConfs,
  setEditChainConfs,
  editChainLookback,
  setEditChainLookback,
  editChainMaxRange,
  setEditChainMaxRange,
  editChainEnabled,
  setEditChainEnabled,
  rpcTestResult,
  rpcTesting,
  runTestChainRPC,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  editChain: ChainConfigItem;
  editChainRPCs: string;
  setEditChainRPCs: (v: string) => void;
  editChainAPIKey: string;
  setEditChainAPIKey: (v: string) => void;
  editChainConfs: string;
  setEditChainConfs: (v: string) => void;
  editChainLookback: string;
  setEditChainLookback: (v: string) => void;
  editChainMaxRange: string;
  setEditChainMaxRange: (v: string) => void;
  editChainEnabled: boolean;
  setEditChainEnabled: (v: boolean) => void;
  rpcTestResult: { ok: boolean; latest_block?: number; latency_ms?: number; error?: string } | null;
  rpcTesting: boolean;
  runTestChainRPC: (chainID: string, customRPCs?: string[], customAPIKey?: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.modalEditChainTitle.replace('{name}', editChain.name).replace('{std}', editChain.token_standard)}
      onClose={onClose}
      onSubmit={onSubmit}
      footer={
        <div className="modal-footer-split">
          <button
            className="btn btn-secondary"
            disabled={rpcTesting}
            onClick={() => runTestChainRPC(editChain.chain_id, parseRPCList(editChainRPCs), editChainAPIKey)}
          >
            {rpcTesting ? t.modalChainTesting : t.modalChainTestRpc}
          </button>
          <div className="flex-gap-8">
            <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
            <button className="btn btn-primary" onClick={onSubmit}>{t.save}</button>
          </div>
        </div>
      }
    >
      <div className="field">
        <label>{t.modalChainRpcUrls}</label>
        <textarea
          className="input mono input-textarea"
          rows={3}
          value={editChainRPCs}
          onChange={(e) => setEditChainRPCs(e.target.value)}
          placeholder="https://..."
        />
      </div>
      {editChain.family === 'tron' && (
        <div className="field">
          <label>
            TronGrid API Key {editChain.has_api_key ? t.modalChainApiKeySaved : t.modalChainApiKeyOpt}
          </label>
          <input
            className="input mono"
            type="password"
            value={editChainAPIKey}
            onChange={(e) => setEditChainAPIKey(e.target.value)}
            placeholder="TRON-PRO-API-KEY"
          />
        </div>
      )}
      <div className="field">
        <label>{t.modalChainConfs}</label>
        <input className="input mono" type="number" value={editChainConfs} onChange={(e) => setEditChainConfs(e.target.value)} />
      </div>
      <CollapsibleSection
        title={t.modalChainAdv}
        summary={`Lookback ${editChainLookback} · Range ${editChainMaxRange}`}
      >
        <div className="form-grid-2">
          <div className="field">
            <label>{t.modalChainLookback}</label>
            <input className="input mono" type="number" value={editChainLookback} onChange={(e) => setEditChainLookback(e.target.value)} />
          </div>
          <div className="field">
            <label>{t.modalChainMaxRange}</label>
            <input className="input mono" type="number" value={editChainMaxRange} onChange={(e) => setEditChainMaxRange(e.target.value)} />
          </div>
        </div>
      </CollapsibleSection>
      <label className="checkbox-row">
        <input type="checkbox" checked={editChainEnabled} onChange={(e) => setEditChainEnabled(e.target.checked)} />
        <span>{t.modalChainEnable}</span>
      </label>
      {rpcTestResult && (
        <div className={`callout ${rpcTestResult.ok ? 'callout-success' : 'callout-danger'}`}>
          {rpcTestResult.ok ? <IconCheck size={15} /> : <IconAlert size={15} />}
          <span>
            {rpcTestResult.ok
              ? t.modalChainRpcOk
                  .replace('{block}', String(rpcTestResult.latest_block ?? ''))
                  .replace('{ms}', String(rpcTestResult.latency_ms ?? ''))
              : rpcTestResult.error}
          </span>
        </div>
      )}
    </Modal>
  );
}

export function AddTokenModal({
  t,
  addTokenChain,
  newTokSymbol,
  setNewTokSymbol,
  newTokDecimals,
  setNewTokDecimals,
  newTokContract,
  setNewTokContract,
  newTokAliases,
  setNewTokAliases,
  newTokEnabled,
  setNewTokEnabled,
  probingToken,
  probeNewToken,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  addTokenChain: ChainConfigItem;
  newTokSymbol: string;
  setNewTokSymbol: (v: string) => void;
  newTokDecimals: string;
  setNewTokDecimals: (v: string) => void;
  newTokContract: string;
  setNewTokContract: (v: string) => void;
  newTokAliases: string;
  setNewTokAliases: (v: string) => void;
  newTokEnabled: boolean;
  setNewTokEnabled: (v: boolean) => void;
  probingToken: boolean;
  probeNewToken: () => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.modalAddTokenTitle.replace('{name}', addTokenChain.name)}
      onClose={onClose}
      onSubmit={onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={onSubmit}>{t.confirm}</button>
        </>
      }
    >
      <div className="form-grid-2">
        <div className="field">
          <label>{t.modalTokenSymbol}</label>
          <input className="input mono" value={newTokSymbol} onChange={(e) => setNewTokSymbol(e.target.value)} placeholder="USDC / DAI / FDUSD" />
        </div>
        <div className="field">
          <label>{t.modalTokenDecimals}</label>
          <input className="input mono" type="number" value={newTokDecimals} onChange={(e) => setNewTokDecimals(e.target.value)} placeholder="6 or 18" />
        </div>
      </div>
      <div className="field">
        <label>{t.modalTokenContract}</label>
        <div className="flex-gap-8">
          <input
            className="input mono flex-1"
            value={newTokContract}
            onChange={(e) => setNewTokContract(e.target.value)}
            placeholder={
              addTokenChain.family === 'tron'
                ? 'T... (34 chars Base58)'
                : addTokenChain.family === 'solana'
                  ? 'SPL Mint address (Base58)'
                  : '0x... (42 chars hex)'
            }
          />
          <button className="btn btn-secondary btn-sm" disabled={probingToken || !addTokenChain.rpc_urls.length} onClick={probeNewToken}>
            {probingToken ? t.modalTokenProbing : t.modalTokenProbe}
          </button>
        </div>
      </div>
      <div className="field">
        <label>{t.modalTokenAliases}</label>
        <input className="input mono" value={newTokAliases} onChange={(e) => setNewTokAliases(e.target.value)} placeholder="USDT" />
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={newTokEnabled} onChange={(e) => setNewTokEnabled(e.target.checked)} />
        <span>{t.modalTokenEnable}</span>
      </label>
    </Modal>
  );
}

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
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.modalAddChainTitle}
      onClose={onClose}
      onSubmit={onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={onSubmit}>{t.confirm}</button>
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
