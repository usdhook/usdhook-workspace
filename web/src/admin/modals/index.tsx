import React from 'react';
import type { useAdminController } from '../useAdminController';
import { CreateProjectModal, EditProjectModal, SecretsModal } from './ProjectModals';
import { AddWalletModal } from './WalletModal';
import { TestOrderModal } from './TestOrderModal';
import { AddChainModal, AddTokenModal, EditChainModal } from './ChainModals';

export type AdminController = ReturnType<typeof useAdminController>;

export function AdminModals({ c }: { c: AdminController }) {
  const { lang, t } = c;
  return (
    <>
      {c.modal === 'create_project' && (
        <CreateProjectModal
          t={t}
          projName={c.projName}
          setProjName={c.setProjName}
          webhookURL={c.webhookURL}
          setWebhookURL={c.setWebhookURL}
          easyPayEnabled={c.easyPayEnabled}
          setEasyPayEnabled={c.setEasyPayEnabled}
          busy={c.modalBusy}
          onClose={() => c.setModal(null)}
          onSubmit={c.createProject}
        />
      )}
      {c.modal === 'edit_project' && (
        <EditProjectModal
          lang={lang}
          t={t}
          editProjName={c.editProjName}
          setEditProjName={c.setEditProjName}
          editProjWebhook={c.editProjWebhook}
          setEditProjWebhook={c.setEditProjWebhook}
          editProjEvents={c.editProjEvents}
          setEditProjEvents={c.setEditProjEvents}
          editProjTTL={c.editProjTTL}
          setEditProjTTL={c.setEditProjTTL}
          editProjGrace={c.editProjGrace}
          setEditProjGrace={c.setEditProjGrace}
          busy={c.modalBusy}
          onClose={() => c.setModal(null)}
          onSubmit={c.saveEditProject}
        />
      )}
      {c.modal === 'show_secrets' && c.createdSecrets && (
        <SecretsModal
          t={t}
          createdSecrets={c.createdSecrets}
          secretTab={c.secretTab}
          setSecretTab={c.setSecretTab}
          copiedKey={c.copiedKey}
          copyVal={c.copyVal}
          onClose={() => c.setModal(null)}
        />
      )}
      {c.modal === 'add_wallet' && (
        <AddWalletModal
          t={t}
          projects={c.projects}
          chainCatalog={c.chainCatalog}
          existingWallets={c.wallets}
          walletProjID={c.walletProjID}
          setWalletProjID={c.setWalletProjID}
          walletAddr={c.walletAddr}
          setWalletAddr={c.setWalletAddr}
          walletChain={c.walletChain}
          handleWalletChainChange={c.handleWalletChainChange}
          onClose={() => c.setModal(null)}
          onSubmitBatch={c.addWalletsBatch}
        />
      )}
      {c.modal === 'create_test_order' && (
        <TestOrderModal
          t={t}
          projects={c.projects}
          chainCatalog={c.chainCatalog}
          testProjID={c.testProjID}
          setTestProjID={c.setTestProjID}
          testAmount={c.testAmount}
          setTestAmount={c.setTestAmount}
          testChain={c.testChain}
          handleTestChainChange={c.handleTestChainChange}
          testAsset={c.testAsset}
          setTestAsset={c.setTestAsset}
          selectedTestChainMeta={c.selectedTestChainMeta}
          testCheckoutURL={c.testCheckoutURL}
          busy={c.modalBusy}
          onClose={() => c.setModal(null)}
          onSubmit={c.createTestOrder}
        />
      )}
      {c.modal === 'edit_chain' && c.editChain && (
        <EditChainModal
          t={t}
          editChain={c.editChain}
          editChainRPCs={c.editChainRPCs}
          setEditChainRPCs={c.setEditChainRPCs}
          editChainAPIKey={c.editChainAPIKey}
          setEditChainAPIKey={c.setEditChainAPIKey}
          editChainConfs={c.editChainConfs}
          setEditChainConfs={c.setEditChainConfs}
          editChainLookback={c.editChainLookback}
          setEditChainLookback={c.setEditChainLookback}
          editChainMaxRange={c.editChainMaxRange}
          setEditChainMaxRange={c.setEditChainMaxRange}
          editChainEnabled={c.editChainEnabled}
          setEditChainEnabled={c.setEditChainEnabled}
          rpcTestResult={c.rpcTestResult}
          rpcTesting={c.rpcTesting}
          busy={c.modalBusy}
          runTestChainRPC={c.runTestChainRPC}
          onClose={() => c.setModal(null)}
          onSubmit={c.saveEditChain}
        />
      )}
      {c.modal === 'add_token' && c.addTokenChain && (
        <AddTokenModal
          t={t}
          addTokenChain={c.addTokenChain}
          newTokSymbol={c.newTokSymbol}
          setNewTokSymbol={c.setNewTokSymbol}
          newTokDecimals={c.newTokDecimals}
          setNewTokDecimals={c.setNewTokDecimals}
          newTokContract={c.newTokContract}
          setNewTokContract={c.setNewTokContract}
          newTokAliases={c.newTokAliases}
          setNewTokAliases={c.setNewTokAliases}
          newTokEnabled={c.newTokEnabled}
          setNewTokEnabled={c.setNewTokEnabled}
          probingToken={c.probingToken}
          busy={c.modalBusy}
          probeNewToken={c.probeNewToken}
          onClose={() => c.setModal(null)}
          onSubmit={c.createToken}
        />
      )}
      {c.modal === 'add_chain' && (
        <AddChainModal
          t={t}
          newChainID={c.newChainID}
          setNewChainID={c.setNewChainID}
          newChainName={c.newChainName}
          setNewChainName={c.setNewChainName}
          newChainEVMID={c.newChainEVMID}
          setNewChainEVMID={c.setNewChainEVMID}
          newChainStd={c.newChainStd}
          setNewChainStd={c.setNewChainStd}
          newChainConfs={c.newChainConfs}
          setNewChainConfs={c.setNewChainConfs}
          newChainRPCs={c.newChainRPCs}
          setNewChainRPCs={c.setNewChainRPCs}
          newChainTxExp={c.newChainTxExp}
          setNewChainTxExp={c.setNewChainTxExp}
          newChainTokExp={c.newChainTokExp}
          setNewChainTokExp={c.setNewChainTokExp}
          newChainEnabled={c.newChainEnabled}
          setNewChainEnabled={c.setNewChainEnabled}
          busy={c.modalBusy}
          onClose={() => c.setModal(null)}
          onSubmit={c.createCustomChain}
        />
      )}
    </>
  );
}
