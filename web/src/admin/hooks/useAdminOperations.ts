import { Dispatch, SetStateAction, useMemo, useState } from 'react';
import type { AdminStrings } from '../i18n';
import type { CatalogChain, ModalKind } from '../types';
import type { ApiMutateFn, ResourceKey } from './useAdminChains';
import type { UndoableOptions } from './useAdminFeedback';

export type ConfirmState = {
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
};

interface Params {
  t: AdminStrings;
  chainCatalog: CatalogChain[];
  projects: any[];
  setProjects: Dispatch<SetStateAction<any[]>>;
  wallets: any[];
  setWallets: Dispatch<SetStateAction<any[]>>;
  orders: any[];
  setOrders: Dispatch<SetStateAction<any[]>>;
  webhooks: any[];
  setWebhooks: Dispatch<SetStateAction<any[]>>;
  inspectedOrder: any | null;
  setInspectedOrder: Dispatch<SetStateAction<any | null>>;
  modalBusy: boolean;
  setModalBusy: Dispatch<SetStateAction<boolean>>;
  setModal: Dispatch<SetStateAction<ModalKind>>;
  setSecretTab: Dispatch<SetStateAction<'raw' | 'env' | 'easypay'>>;
  setConfirmState: Dispatch<SetStateAction<ConfirmState | null>>;
  projectNameById: (id: string) => string;
  apiMutate: ApiMutateFn;
  fetchOrders: () => Promise<void>;
  refreshResources: (targets: ResourceKey[]) => Promise<void>;
  showToast: (kind: 'success' | 'error', text: string) => void;
  setPending: (key: string, on: boolean) => void;
  scheduleUndoable: (opts: UndoableOptions) => void;
}

export function useAdminOperations({
  t,
  chainCatalog,
  projects,
  setProjects,
  wallets,
  setWallets,
  orders,
  setOrders,
  webhooks,
  setWebhooks,
  inspectedOrder,
  setInspectedOrder,
  modalBusy,
  setModalBusy,
  setModal,
  setSecretTab,
  setConfirmState,
  projectNameById,
  apiMutate,
  fetchOrders,
  refreshResources,
  showToast,
  setPending,
  scheduleUndoable,
}: Params) {
  const [projName, setProjName] = useState('');
  const [webhookURL, setWebhookURL] = useState('');
  const [easyPayEnabled, setEasyPayEnabled] = useState(false);
  const [createdSecrets, setCreatedSecrets] = useState<any>(null);

  const [editProjID, setEditProjID] = useState('');
  const [editProjName, setEditProjName] = useState('');
  const [editProjWebhook, setEditProjWebhook] = useState('');
  const [editProjEvents, setEditProjEvents] = useState<string[]>([]);
  const [editProjTTL, setEditProjTTL] = useState('1800');
  const [editProjGrace, setEditProjGrace] = useState('1800');

  const [walletProjID, setWalletProjID] = useState('');
  const [walletChain, setWalletChain] = useState('tron');
  const [walletAsset, setWalletAsset] = useState('USDT');
  const [walletAddr, setWalletAddr] = useState('');

  const [testProjID, setTestProjID] = useState('');
  const [testAmount, setTestAmount] = useState('19.90');
  const [testChain, setTestChain] = useState('');
  const [testAsset, setTestAsset] = useState('USDT');
  const [testCheckoutURL, setTestCheckoutURL] = useState('');
  const [bindOrderIDs, setBindOrderIDs] = useState<Record<string, string>>({});

  const selectedWalletChainMeta = useMemo(
    () => chainCatalog.find((c) => c.id === walletChain) || chainCatalog[0] || null,
    [chainCatalog, walletChain]
  );
  const selectedWalletTokenMeta = useMemo(
    () => selectedWalletChainMeta?.tokens.find((tk) => tk.symbol === walletAsset) || selectedWalletChainMeta?.tokens[0] || null,
    [selectedWalletChainMeta, walletAsset]
  );
  const selectedTestChainMeta = useMemo(
    () => chainCatalog.find((c) => c.id === testChain) || null,
    [chainCatalog, testChain]
  );

  const handleWalletChainChange = (nextChain: string) => {
    setWalletChain(nextChain);
    const meta = chainCatalog.find((c) => c.id === nextChain);
    if (meta && meta.tokens.length > 0 && !meta.tokens.some((tk) => tk.symbol === walletAsset)) {
      setWalletAsset(meta.tokens[0].symbol);
    }
  };

  const handleTestChainChange = (nextChain: string) => {
    setTestChain(nextChain);
    const meta = chainCatalog.find((c) => c.id === nextChain);
    if (meta && meta.tokens.length > 0 && !meta.tokens.some((tk) => tk.symbol === testAsset)) {
      setTestAsset(meta.tokens[0].symbol);
    }
  };

  const createProject = async () => {
    if (modalBusy) return;
    setModalBusy(true);
    try {
      const data = await apiMutate(
        '/admin/api/projects',
        'POST',
        { name: projName.trim(), webhook_url: webhookURL.trim(), easypay_enabled: easyPayEnabled },
        'Failed to create project'
      );
      if (!data) return;
      setCreatedSecrets(data);
      setProjName('');
      setWebhookURL('');
      setEasyPayEnabled(false);
      setModal('show_secrets');
      showToast('success', `${data.name} created`);
      await refreshResources(['projects']);
    } finally {
      setModalBusy(false);
    }
  };

  const openEditProject = (p: any) => {
    setEditProjID(p.ID);
    setEditProjName(p.Name || '');
    setEditProjWebhook(p.WebhookURL || '');
    setEditProjEvents(Array.isArray(p.WebhookEvents) ? p.WebhookEvents : []);
    setEditProjTTL(String(p.OrderTTLSeconds || 1800));
    setEditProjGrace(String(p.GracePeriodSeconds ?? 1800));
    setModal('edit_project');
  };

  const saveEditProject = async () => {
    if (modalBusy) return;
    setModalBusy(true);
    try {
      const data = await apiMutate(
        `/admin/api/projects/${editProjID}`,
        'PATCH',
        {
          name: editProjName.trim(),
          webhook_url: editProjWebhook.trim(),
          webhook_events: editProjEvents,
          webhook_events_set: true,
          order_ttl_seconds: parseInt(editProjTTL, 10),
          grace_period_seconds: parseInt(editProjGrace, 10),
        },
        'Update failed'
      );
      if (!data) return;
      setModal(null);
      showToast('success', t.toastProjectUpdated);
      await refreshResources(['projects']);
    } finally {
      setModalBusy(false);
    }
  };

  const rotateProjectSecrets = (p: any) => {
    setConfirmState({
      title: t.confirmRotateTitle.replace('{name}', p.Name),
      description: t.confirmRotateDesc,
      consequences: [t.confirmRotateCons1, t.confirmRotateCons2],
      confirmLabel: t.confirmRotateBtn,
      danger: true,
      onConfirm: async () => {
        const data = await apiMutate(`/admin/api/projects/${p.ID}/rotate-secrets`, 'POST', undefined, 'Rotate failed');
        if (!data) return;
        setSecretTab('raw');
        setCreatedSecrets(data);
        setModal('show_secrets');
        showToast('success', t.toastSecretsRotated);
        await refreshResources(['projects']);
      },
    });
  };

  const toggleProjectEasyPay = async (p: any) => {
    const nextVal = !p.EasyPayEnabled;
    const prev = projects;
    setPending(`ep-${p.ID}`, true);
    setProjects((list) => list.map((item) => (item.ID === p.ID ? { ...item, EasyPayEnabled: nextVal } : item)));
    try {
      const data = await apiMutate(`/admin/api/projects/${p.ID}`, 'PATCH', { easypay_enabled: nextVal }, 'Update failed');
      if (!data) {
        setProjects(prev);
        return;
      }
      if (data.easypay_secret) {
        setSecretTab('easypay');
        setCreatedSecrets({ name: p.Name, api_key: p.APIKey, easypay_secret: data.easypay_secret });
        setModal('show_secrets');
      }
      showToast('success', `${p.Name} EasyPay ${nextVal ? 'ON' : 'OFF'}`);
      await refreshResources(['projects']);
    } finally {
      setPending(`ep-${p.ID}`, false);
    }
  };

  const addWalletsBatch = async (targets: { chain: string; asset: string }[]) => {
    if (!walletProjID) return showToast('error', t.toastSelectProject);
    const addr = walletAddr.trim();
    if (!addr || targets.length === 0) return;

    const existingSameProject = new Set<string>();
    const existingOtherProject = new Map<string, string>();
    for (const w of wallets) {
      const wa = String(w.Address || '');
      const sameAddr = addr.startsWith('0x') ? wa.toLowerCase() === addr.toLowerCase() : wa === addr;
      if (!sameAddr) continue;
      const key = `${w.Chain}:${w.Asset}`;
      if (w.ProjectID === walletProjID) existingSameProject.add(key);
      else existingOtherProject.set(key, projectNameById(w.ProjectID));
    }

    let created = 0;
    let skipped = 0;
    const conflicts: string[] = [];
    for (const tg of targets) {
      const key = `${tg.chain}:${tg.asset}`;
      if (existingSameProject.has(key)) {
        skipped++;
        continue;
      }
      if (existingOtherProject.has(key)) {
        conflicts.push(`${tg.chain.toUpperCase()}/${tg.asset} (${existingOtherProject.get(key)})`);
        continue;
      }
      const data = await apiMutate(
        `/admin/api/projects/${walletProjID}/wallets`,
        'POST',
        { chain: tg.chain, asset: tg.asset, address: addr },
        `Failed to add ${tg.chain.toUpperCase()} / ${tg.asset}`
      );
      if (data) {
        created++;
        existingSameProject.add(key);
      }
    }
    if (conflicts.length > 0 && created === 0) {
      showToast('error', `Address already bound to another project: ${conflicts.join(', ')}`);
      return;
    }
    if (created > 0 || skipped > 0) {
      setWalletAddr('');
      setModal(null);
      const parts: string[] = [];
      if (created > 0) parts.push(`Added ${created}`);
      if (skipped > 0) parts.push(`skipped ${skipped} existing`);
      if (conflicts.length > 0) parts.push(`${conflicts.length} used by another project`);
      showToast(
        'success',
        parts.length === 1 && created === 1 && targets.length === 1
          ? `${targets[0].chain.toUpperCase()} / ${targets[0].asset} added`
          : parts.join(', '),
      );
      await refreshResources(['wallets']);
    }
  };

  const toggleWallet = async (w: any) => {
    const nextVal = !w.IsEnabled;
    const prev = wallets;
    setPending(`w-${w.ID}`, true);
    setWallets((list) => list.map((item) => (item.ID === w.ID ? { ...item, IsEnabled: nextVal } : item)));
    try {
      if (!(await apiMutate(`/admin/api/wallets/${w.ID}`, 'PATCH', { is_enabled: nextVal }, 'Failed'))) {
        setWallets(prev);
        return;
      }
      showToast('success', nextVal ? t.toastWalletEnabled : t.toastWalletDisabled);
      void refreshResources(['wallets']);
    } finally {
      setPending(`w-${w.ID}`, false);
    }
  };

  const deleteWallet = (w: any) => {
    const snapshot = wallets;
    scheduleUndoable({
      text: t.toastWalletRemoved.replace('{chain}', w.Chain.toUpperCase()).replace('{asset}', w.Asset),
      applyOptimistic: () => setWallets((list) => list.filter((item) => item.ID !== w.ID)),
      rollback: () => setWallets(snapshot),
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/wallets/${w.ID}`, 'DELETE', undefined, 'Delete failed', keepalive))) {
          setWallets(snapshot);
          return;
        }
        if (!keepalive) void refreshResources(['wallets']);
      },
    });
  };

  const createTestOrder = async () => {
    if (modalBusy) return;
    if (!testProjID) return showToast('error', t.toastSelectProject);
    setModalBusy(true);
    try {
      const data = await apiMutate(
        '/admin/api/orders/test',
        'POST',
        { project_id: testProjID, fiat_currency: 'USD', fiat_amount: testAmount.trim(), chain: testChain, asset: testChain ? testAsset : '' },
        'Failed to create test order'
      );
      if (!data) return;
      setTestCheckoutURL(`/checkout/${data.checkout_token}`);
      showToast('success', `${data.order_id} created`);
      await refreshResources(['orders']);
    } finally {
      setModalBusy(false);
    }
  };

  const cancelOrder = (o: any) => {
    const snapshot = orders;
    const prevInspected = inspectedOrder;
    scheduleUndoable({
      text: t.toastOrderCancelled.replace('{id}', o.ID),
      applyOptimistic: () => {
        setOrders((list) => list.map((item) => (item.ID === o.ID ? { ...item, Status: 'cancelled' } : item)));
        if (inspectedOrder?.ID === o.ID) setInspectedOrder({ ...inspectedOrder, Status: 'cancelled' });
      },
      rollback: () => {
        setOrders(snapshot);
        if (prevInspected?.ID === o.ID) setInspectedOrder(prevInspected);
      },
      commit: async (keepalive) => {
        if (!(await apiMutate(`/admin/api/orders/${o.ID}/cancel`, 'POST', undefined, 'Cancel failed', keepalive))) {
          setOrders(snapshot);
          if (prevInspected?.ID === o.ID) setInspectedOrder(prevInspected);
          return;
        }
        if (!keepalive) void fetchOrders();
      },
    });
  };

  const markOrderPaid = (o: any) => {
    const proj = projects.find((p) => p.ID === o.ProjectID);
    setConfirmState({
      title: t.confirmMarkPaidTitle,
      description: t.confirmMarkPaidDesc
        .replace('{id}', o.ID)
        .replace('{amount}', o.FiatAmount)
        .replace('{currency}', o.FiatCurrency),
      consequences: [
        t.confirmMarkPaidCons1.replace(
          '{url}',
          proj?.WebhookURL ? `${t.confirmMarkPaidUrlPrefix}${proj.WebhookURL}` : ''
        ),
        t.confirmMarkPaidCons2,
      ],
      confirmLabel: t.confirmMarkPaidBtn,
      danger: false,
      onConfirm: async () => {
        setPending(`paid-${o.ID}`, true);
        try {
          if (!(await apiMutate(`/admin/api/orders/${o.ID}/mark-paid`, 'POST', undefined, 'Action failed'))) return;
          setOrders((list) => list.map((item) => (item.ID === o.ID ? { ...item, Status: 'paid' } : item)));
          if (inspectedOrder?.ID === o.ID) setInspectedOrder({ ...inspectedOrder, Status: 'paid' });
          showToast('success', `${o.ID} marked paid`);
          await refreshResources(['orders', 'webhooks']);
        } finally {
          setPending(`paid-${o.ID}`, false);
        }
      },
    });
  };

  const bindOrphan = async (txID: string) => {
    const orderID = bindOrderIDs[txID];
    if (!orderID) return showToast('error', t.toastOrderIdRequired);
    setPending(`bind-${txID}`, true);
    try {
      if (!(await apiMutate(`/admin/api/transactions/${txID}/bind`, 'POST', { order_id: orderID }, 'Bind failed'))) return;
      showToast('success', `Bound to ${orderID}`);
      await refreshResources(['orphans', 'orders', 'webhooks']);
    } finally {
      setPending(`bind-${txID}`, false);
    }
  };

  const resendWebhook = async (whID: string) => {
    const prev = webhooks;
    setPending(`wh-${whID}`, true);
    setWebhooks((list) => list.map((w) => (w.ID === whID ? { ...w, Status: 'delivering' } : w)));
    try {
      if (!(await apiMutate(`/admin/api/webhooks/${whID}/resend`, 'POST', undefined, 'Resend failed'))) {
        setWebhooks(prev);
        return;
      }
      showToast('success', t.toastWebhookRequeued.replace('{id}', whID));
      void refreshResources(['webhooks']);
    } finally {
      setPending(`wh-${whID}`, false);
    }
  };

  return {
    projName, setProjName, webhookURL, setWebhookURL, easyPayEnabled, setEasyPayEnabled, createdSecrets, createProject,
    editProjName, setEditProjName, editProjWebhook, setEditProjWebhook, editProjEvents, setEditProjEvents, editProjTTL, setEditProjTTL, editProjGrace, setEditProjGrace,
    openEditProject, saveEditProject, rotateProjectSecrets, toggleProjectEasyPay,
    walletProjID, setWalletProjID, walletChain, handleWalletChainChange, walletAsset, setWalletAsset, walletAddr, setWalletAddr,
    selectedWalletChainMeta, selectedWalletTokenMeta, addWalletsBatch, toggleWallet, deleteWallet,
    testProjID, setTestProjID, testAmount, setTestAmount, testChain, handleTestChainChange, testAsset, setTestAsset,
    testCheckoutURL, setTestCheckoutURL, selectedTestChainMeta, createTestOrder, cancelOrder, markOrderPaid,
    bindOrderIDs, setBindOrderIDs, bindOrphan, resendWebhook,
  };
}
