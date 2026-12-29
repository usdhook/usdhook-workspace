import { Dispatch, SetStateAction, useState } from 'react';
import { safeFetchJSON } from '../../lib/ui';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem, ChainConfigToken, ModalKind } from '../types';
import type { UndoableOptions } from './useAdminFeedback';

export type ResourceKey = 'health' | 'catalog' | 'chains' | 'settings' | 'projects' | 'wallets' | 'orphans' | 'webhooks' | 'orders';

export type ApiMutateFn = (
  url: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: any,
  errFallback?: string,
  keepalive?: boolean
) => Promise<any | null>;

export function parseRPCList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function scannerLagLimit(chain: string): number {
  return chain.toLowerCase() === 'base' ? 250 : 50;
}

interface Params {
  t: AdminStrings;
  csrf: string;
  chainConfigs: ChainConfigItem[];
  setChainConfigs: Dispatch<SetStateAction<ChainConfigItem[]>>;
  modalBusy: boolean;
  setModalBusy: Dispatch<SetStateAction<boolean>>;
  setModal: Dispatch<SetStateAction<ModalKind>>;
  apiMutate: ApiMutateFn;
  refreshResources: (targets: ResourceKey[]) => Promise<void>;
  showToast: (kind: 'success' | 'error', text: string) => void;
  setPending: (key: string, on: boolean) => void;
  scheduleUndoable: (opts: UndoableOptions) => void;
}

export function useAdminChains({
  t,
  csrf,
  chainConfigs,
  setChainConfigs,
  modalBusy,
  setModalBusy,
  setModal,
  apiMutate,
  refreshResources,
  showToast,
  setPending,
  scheduleUndoable,
}: Params) {
  const [editChain, setEditChain] = useState<ChainConfigItem | null>(null);
  const [editChainRPCs, setEditChainRPCs] = useState('');
  const [editChainAPIKey, setEditChainAPIKey] = useState('');
  const [editChainConfs, setEditChainConfs] = useState('15');
  const [editChainLookback, setEditChainLookback] = useState('20');
  const [editChainMaxRange, setEditChainMaxRange] = useState('200');
  const [editChainEnabled, setEditChainEnabled] = useState(true);
  const [rpcTestResult, setRpcTestResult] = useState<{ ok: boolean; latest_block?: number; latency_ms?: number; error?: string } | null>(null);
  const [rpcTesting, setRpcTesting] = useState(false);

  const [addTokenChain, setAddTokenChain] = useState<ChainConfigItem | null>(null);
  const [newTokSymbol, setNewTokSymbol] = useState('');
  const [newTokContract, setNewTokContract] = useState('');
  const [newTokDecimals, setNewTokDecimals] = useState('6');
  const [newTokAliases, setNewTokAliases] = useState('');
  const [newTokEnabled, setNewTokEnabled] = useState(true);
  const [probingToken, setProbingToken] = useState(false);

  const [newChainID, setNewChainID] = useState('');
  const [newChainName, setNewChainName] = useState('');
  const [newChainEVMID, setNewChainEVMID] = useState('');
  const [newChainStd, setNewChainStd] = useState('ERC-20');
  const [newChainRPCs, setNewChainRPCs] = useState('');
  const [newChainTxExp, setNewChainTxExp] = useState('');
  const [newChainTokExp, setNewChainTokExp] = useState('');
  const [newChainConfs, setNewChainConfs] = useState('20');
  const [newChainEnabled, setNewChainEnabled] = useState(true);

  const openEditChain = (c: ChainConfigItem) => {
    setEditChain(c);
    setEditChainRPCs((c.rpc_urls || []).join('\n'));
    setEditChainAPIKey('');
    setEditChainConfs(String(c.required_confirmations || 15));
    setEditChainLookback(String(c.reorg_lookback_blocks || 20));
    setEditChainMaxRange(String(c.max_scan_block_range || 200));
    setEditChainEnabled(c.is_enabled);
    setRpcTestResult(null);
    setModal('edit_chain');
  };

  const saveEditChain = async () => {
    if (!editChain || modalBusy) return;
    setModalBusy(true);
    try {
      const payload: any = {
        is_enabled: editChainEnabled,
        rpc_urls: parseRPCList(editChainRPCs),
        rpc_urls_set: true,
        required_confirmations: parseInt(editChainConfs, 10),
        reorg_lookback_blocks: parseInt(editChainLookback, 10),
        max_scan_block_range: parseInt(editChainMaxRange, 10),
      };
      if (editChainAPIKey.trim() !== '') payload.api_key = editChainAPIKey.trim();
      if (!(await apiMutate(`/admin/api/chains/${editChain.chain_id}`, 'PATCH', payload, 'Failed to update chain'))) return;
      setModal(null);
      showToast('success', t.toastChainUpdated.replace('{name}', editChain.name));
      await refreshResources(['chains', 'catalog', 'health']);
    } finally {
      setModalBusy(false);
    }
  };

  const toggleChainEnabled = async (c: ChainConfigItem) => {
    const next = !c.is_enabled;
    if (next && (!c.rpc_urls || c.rpc_urls.length === 0)) {
      openEditChain({ ...c, is_enabled: true });
      showToast('error', t.toastChainNeedRpc);
      return;
    }
    const snapshot = chainConfigs;
    if (!next) {
      scheduleUndoable({
        text: t.toastChainDisabled.replace('{name}', c.name),
        applyOptimistic: () =>
          setChainConfigs((list) =>
            list.map((item) => (item.chain_id === c.chain_id ? { ...item, is_enabled: false, scanner_active: false } : item))
          ),
        rollback: () => setChainConfigs(snapshot),
        commit: async (keepalive) => {
          if (!(await apiMutate(`/admin/api/chains/${c.chain_id}`, 'PATCH', { is_enabled: false }, 'Update failed', keepalive))) {
            setChainConfigs(snapshot);
            return;
          }
          if (!keepalive) void refreshResources(['chains', 'catalog', 'health']);
        },
      });
      return;
    }
    setPending(`ch-${c.chain_id}`, true);
    setChainConfigs((list) =>
      list.map((item) => (item.chain_id === c.chain_id ? { ...item, is_enabled: true, scanner_active: true } : item))
    );
    try {
      if (!(await apiMutate(`/admin/api/chains/${c.chain_id}`, 'PATCH', { is_enabled: true }, 'Update failed'))) {
        setChainConfigs(snapshot);
        return;
      }
      showToast('success', t.toastChainEnabled.replace('{name}', c.name));
      void refreshResources(['chains', 'catalog', 'health']);
    } finally {
      setPending(`ch-${c.chain_id}`, false);
    }
  };

  const runTestChainRPC = async (chainID: string, customRPCs?: string[], customAPIKey?: string) => {
    setRpcTesting(true);
    setPending(`rpc-${chainID}`, true);
    setRpcTestResult(null);
    try {
      const body: any = {};
      if (customRPCs && customRPCs.length > 0) body.rpc_urls = customRPCs;
      if (customAPIKey && customAPIKey.trim() !== '') body.api_key = customAPIKey.trim();
      const res = await safeFetchJSON(`/admin/api/chains/${chainID}/test-rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errText = res.data.error || 'RPC test failed';
        setRpcTestResult({ ok: false, error: errText });
        showToast('error', errText);
        return;
      }
      setRpcTestResult(res.data);
      if (res.data.ok) {
        showToast(
          'success',
          t.toastRpcOk
            .replace('{block}', String(res.data.latest_block))
            .replace('{ms}', String(res.data.latency_ms))
        );
      } else {
        showToast('error', res.data.error || 'RPC unreachable');
      }
    } finally {
      setRpcTesting(false);
      setPending(`rpc-${chainID}`, false);
    }
  };

  const openAddToken = (c: ChainConfigItem) => {
    setAddTokenChain(c);
    setNewTokSymbol('');
    setNewTokContract('');
    setNewTokDecimals(c.chain_id === 'bsc' ? '18' : '6');
    setNewTokAliases('');
    setNewTokEnabled(true);
    setModal('add_token');
  };

  const probeNewToken = async () => {
    if (!addTokenChain || !newTokContract.trim()) {
      return showToast('error', t.toastContractRequired);
    }
    setProbingToken(true);
    try {
      const data = await apiMutate(
        `/admin/api/chains/${addTokenChain.chain_id}/probe-token`,
        'POST',
        { contract_address: newTokContract.trim() },
        'Probe failed'
      );
      if (!data) return;
      if (data.symbol) setNewTokSymbol(data.symbol);
      if (data.decimals) setNewTokDecimals(String(data.decimals));
      showToast(
        'success',
        t.toastTokenDetected
          .replace('{symbol}', String(data.symbol))
          .replace('{decimals}', String(data.decimals))
      );
    } finally {
      setProbingToken(false);
    }
  };

  const createCustomChain = async () => {
    if (modalBusy) return;
    setModalBusy(true);
    try {
      const data = await apiMutate(
        '/admin/api/chains',
        'POST',
        {
          chain_id: newChainID.trim().toLowerCase(),
          name: newChainName.trim(),
          evm_chain_id: parseInt(newChainEVMID, 10),
          token_standard: newChainStd.trim() || 'ERC-20',
          rpc_urls: parseRPCList(newChainRPCs),
          explorer_tx_base_url: newChainTxExp.trim(),
          explorer_token_base_url: newChainTokExp.trim(),
          required_confirmations: parseInt(newChainConfs, 10) || 20,
          is_enabled: newChainEnabled,
        },
        'Failed to add chain'
      );
      if (!data) return;
      setNewChainID('');
      setNewChainName('');
      setNewChainEVMID('');
      setNewChainRPCs('');
      setNewChainTxExp('');
      setNewChainTokExp('');
      setModal(null);
      showToast('success', t.toastChainAdded.replace('{name}', data.name));
      await refreshResources(['chains', 'catalog', 'health']);
    } finally {
      setModalBusy(false);
    }
  };

  const createToken = async () => {
    if (!addTokenChain || modalBusy) return;
    setModalBusy(true);
    try {
      const aliases = newTokAliases.split(',').map((s) => s.trim()).filter(Boolean);
      const data = await apiMutate(
        `/admin/api/chains/${addTokenChain.chain_id}/tokens`,
        'POST',
        { symbol: newTokSymbol.trim(), contract_address: newTokContract.trim(), decimals: parseInt(newTokDecimals, 10), aliases, is_enabled: newTokEnabled },
        'Failed to add token'
      );
      if (!data) return;
      setModal(null);
      showToast('success', t.toastTokenAdded.replace('{symbol}', newTokSymbol.toUpperCase()));
      await refreshResources(['chains', 'catalog']);
    } finally {
      setModalBusy(false);
    }
  };

  const toggleTokenEnabled = async (tk: ChainConfigToken) => {
    const nextVal = !tk.is_enabled;
    const snapshot = chainConfigs;
    setPending(`tk-${tk.id}`, true);
    setChainConfigs((list) =>
      list.map((ch) =>
        ch.chain_id === tk.chain_id
          ? { ...ch, tokens: ch.tokens.map((item) => (item.id === tk.id ? { ...item, is_enabled: nextVal } : item)) }
          : ch
      )
    );
    try {
      if (!(await apiMutate(`/admin/api/tokens/${tk.id}`, 'PATCH', { is_enabled: nextVal }, 'Update failed'))) {
        setChainConfigs(snapshot);
        return;
      }
      showToast('success', (nextVal ? t.toastTokenEnabled : t.toastTokenDisabled).replace('{symbol}', tk.symbol));
      void refreshResources(['chains', 'catalog']);
    } finally {
      setPending(`tk-${tk.id}`, false);
    }
  };

  const deleteToken = (tk: ChainConfigToken) => {
    const snapshot = chainConfigs;
    scheduleUndoable({
      text: t.toastTokenDeleted.replace('{chain}', tk.chain_id.toUpperCase()).replace('{symbol}', tk.symbol),
      applyOptimistic: () =>
        setChainConfigs((list) =>
          list.map((ch) =>
            ch.chain_id === tk.chain_id ? { ...ch, tokens: ch.tokens.filter((item) => item.id !== tk.id) } : ch
          )
        ),
      rollback: () => setChainConfigs(snapshot),
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/tokens/${tk.id}`, 'DELETE', undefined, 'Delete failed', keepalive))) {
          setChainConfigs(snapshot);
          return;
        }
        if (!keepalive) void refreshResources(['chains', 'catalog']);
      },
    });
  };

  return {
    editChain, editChainRPCs, setEditChainRPCs, editChainAPIKey, setEditChainAPIKey,
    editChainConfs, setEditChainConfs, editChainLookback, setEditChainLookback,
    editChainMaxRange, setEditChainMaxRange, editChainEnabled, setEditChainEnabled,
    rpcTestResult, rpcTesting, openEditChain, saveEditChain, toggleChainEnabled, runTestChainRPC,
    addTokenChain, newTokSymbol, setNewTokSymbol, newTokContract, setNewTokContract,
    newTokDecimals, setNewTokDecimals, newTokAliases, setNewTokAliases, newTokEnabled, setNewTokEnabled,
    probingToken, openAddToken, probeNewToken, createToken, toggleTokenEnabled, deleteToken,
    newChainID, setNewChainID, newChainName, setNewChainName, newChainEVMID, setNewChainEVMID,
    newChainStd, setNewChainStd, newChainRPCs, setNewChainRPCs, newChainTxExp, setNewChainTxExp,
    newChainTokExp, setNewChainTokExp, newChainConfs, setNewChainConfs, newChainEnabled, setNewChainEnabled,
    createCustomChain,
  };
}
