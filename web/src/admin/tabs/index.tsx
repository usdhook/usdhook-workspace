import React from 'react';
import { safeFetchJSON } from '../../lib/ui';
import { scannerLagLimit, useAdminController } from '../useAdminController';
import { ChainsTab } from './ChainsTab';
import { FinanceTab } from './FinanceTab';
import { OrdersTab } from './OrdersTab';
import { OrphansTab } from './OrphansTab';
import { OverviewTab } from './OverviewTab';
import { ProjectsTab } from './ProjectsTab';
import { SecurityTab } from './SecurityTab';
import { SettingsTab } from './SettingsTab';
import { WalletsTab } from './WalletsTab';
import { WebhooksTab } from './WebhooksTab';

type AdminController = ReturnType<typeof useAdminController>;

export function AdminTabContent({ c, demoMode }: { c: AdminController; demoMode: boolean }) {
  const { lang, t } = c;
  switch (c.page) {
    case 'overview':
      return (
        <OverviewTab
          lang={lang}
          t={t}
          demoMode={demoMode}
          showOnboarding={c.showOnboarding}
          onboardingSteps={c.onboardingSteps}
          onboardingDoneCount={c.onboardingDoneCount}
          onDismissOnboarding={c.dismissOnboarding}
          orphans={c.orphans}
          degradedScanners={c.degradedScanners}
          failedWebhooksCount={c.failedWebhooksCount}
          chainConfigs={c.chainConfigs}
          scanners={c.scanners}
          scannerLagLimit={scannerLagLimit}
          kpis={c.kpis}
          ordersTotal={c.ordersTotal}
          wallets={c.wallets}
          projects={c.projects}
          orders={c.orders}
          setPage={c.setPage}
          openEditChain={c.openEditChain}
          openOrderDrawer={c.openOrderDrawer}
          onOpenTestOrder={() => { c.setTestCheckoutURL(''); c.setModal('create_test_order'); }}
          refreshTick={c.refreshTick}
        />
      );
    case 'finance':
      return (
        <FinanceTab
          lang={lang}
          t={t}
          projects={c.projects}
          chainConfigs={c.chainConfigs}
          copiedKey={c.copiedKey}
          onCopy={c.copyVal}
          onSelectOrder={(orderId) => {
            const found = c.orders.find((o) => o.ID === orderId);
            if (found) {
              c.openOrderDrawer(found);
              return;
            }
            void safeFetchJSON(`/admin/api/orders?q=${encodeURIComponent(orderId)}&limit=5`).then((res) => {
              const matched = res.ok ? (res.data?.items || []).find((o: any) => o.ID === orderId) : null;
              if (matched) {
                c.openOrderDrawer(matched);
              } else {
                c.setPage('orders');
                c.setOrderQuery(orderId);
                c.setOrderStatus('all');
                c.setOrderOffset(0);
                void c.fetchOrders(orderId, 'all', 0);
              }
            });
          }}
          onNavigateOrders={(status) => {
            const st = status || 'all';
            c.setPage('orders');
            c.setOrderStatus(st);
            c.setOrderOffset(0);
            void c.fetchOrders(c.orderQuery, st, 0);
          }}
          onNavigateOrphans={() => c.setPage('orphans')}
        />
      );
    case 'projects':
      return (
        <ProjectsTab
          lang={lang}
          t={t}
          demoMode={demoMode}
          projects={c.projects}
          copiedKey={c.copiedKey}
          pendingIds={c.pendingIds}
          copyVal={c.copyVal}
          openEditProject={c.openEditProject}
          toggleProjectEasyPay={c.toggleProjectEasyPay}
          rotateProjectSecrets={c.rotateProjectSecrets}
          onNewProject={() => c.setModal('create_project')}
        />
      );
    case 'wallets':
      return (
        <WalletsTab
          t={t}
          demoMode={demoMode}
          wallets={c.wallets}
          chainCatalog={c.chainCatalog}
          chainConfigs={c.chainConfigs}
          pendingIds={c.pendingIds}
          projectNameById={c.projectNameById}
          setPage={c.setPage}
          openEditChain={c.openEditChain}
          toggleWallet={c.toggleWallet}
          deleteWallet={c.deleteWallet}
          onAddWallet={() => c.setModal('add_wallet')}
        />
      );
    case 'chains':
      return (
        <ChainsTab
          t={t}
          demoMode={demoMode}
          chainConfigs={c.chainConfigs}
          expandedChains={c.expandedChains}
          setExpandedChains={c.setExpandedChains}
          pendingIds={c.pendingIds}
          copiedKey={c.copiedKey}
          copyVal={c.copyVal}
          runTestChainRPC={c.runTestChainRPC}
          openEditChain={c.openEditChain}
          openAddToken={c.openAddToken}
          toggleChainEnabled={c.toggleChainEnabled}
          toggleTokenEnabled={c.toggleTokenEnabled}
          deleteToken={c.deleteToken}
        />
      );
    case 'orders':
      return (
        <OrdersTab
          lang={lang}
          t={t}
          demoMode={demoMode}
          orders={c.orders}
          ordersTotal={c.ordersTotal}
          projects={c.projects}
          orderProjectId={c.orderProjectId}
          setOrderProjectId={c.setOrderProjectId}
          orderQuery={c.orderQuery}
          setOrderQuery={c.setOrderQuery}
          orderStatus={c.orderStatus}
          setOrderStatus={c.setOrderStatus}
          orderOffset={c.orderOffset}
          setOrderOffset={c.setOrderOffset}
          orderLimit={c.orderLimit}
          orderSearchRef={c.orderSearchRef}
          selectedRowIdx={c.selectedRowIdx}
          setSelectedRowIdx={c.setSelectedRowIdx}
          pendingIds={c.pendingIds}
          fetchOrders={c.fetchOrders}
          openOrderDrawer={c.openOrderDrawer}
          markOrderPaid={c.markOrderPaid}
          cancelOrder={c.cancelOrder}
          onOpenTestOrder={() => { c.setTestCheckoutURL(''); c.setModal('create_test_order'); }}
        />
      );
    case 'orphans':
      return (
        <OrphansTab
          t={t}
          orphans={c.orphans}
          orders={c.orders}
          bindOrderIDs={c.bindOrderIDs}
          setBindOrderIDs={c.setBindOrderIDs}
          pendingIds={c.pendingIds}
          bindOrphan={c.bindOrphan}
        />
      );
    case 'webhooks':
      return (
        <WebhooksTab
          lang={lang}
          t={t}
          demoMode={demoMode}
          webhooks={c.webhooks}
          selectedRowIdx={c.selectedRowIdx}
          setSelectedRowIdx={c.setSelectedRowIdx}
          setInspectedWebhook={c.setInspectedWebhook}
          pendingIds={c.pendingIds}
          resendWebhook={c.resendWebhook}
        />
      );
    case 'settings':
      return (
        <SettingsTab
          t={t}
          demoMode={demoMode}
          rateMarkupBps={c.rateMarkupBps}
          setRateMarkupBps={c.setRateMarkupBps}
          rateOverridesText={c.rateOverridesText}
          setRateOverridesText={c.setRateOverridesText}
          saveRateSettings={c.saveRateSettings}
          previewAmount={c.previewAmount}
          setPreviewAmount={c.setPreviewAmount}
          previewFiat={c.previewFiat}
          setPreviewFiat={c.setPreviewFiat}
          runRatePreview={c.runRatePreview}
          ratePreview={c.ratePreview}
          tgEnabled={c.tgEnabled}
          setTgEnabled={c.setTgEnabled}
          hasTgToken={c.hasTgToken}
          tgBotToken={c.tgBotToken}
          setTgBotToken={c.setTgBotToken}
          tgChatID={c.tgChatID}
          setTgChatID={c.setTgChatID}
          tgLang={c.tgLang}
          setTgLang={c.setTgLang}
          tgTesting={c.tgTesting}
          saveTelegramSettings={c.saveTelegramSettings}
          sendTestTelegram={c.sendTestTelegram}
          scannerIntervalSec={c.scannerIntervalSec}
          setScannerIntervalSec={c.setScannerIntervalSec}
          scannerIdleIntervalSec={c.scannerIdleIntervalSec}
          setScannerIdleIntervalSec={c.setScannerIdleIntervalSec}
          saveScannerSettings={c.saveScannerSettings}
        />
      );
    case 'security':
      return (
        <SecurityTab
          t={t}
          demoMode={demoMode}
          curPass={c.curPass}
          setCurPass={c.setCurPass}
          newPass={c.newPass}
          setNewPass={c.setNewPass}
          changePassword={c.changePassword}
          totpEnabled={c.totpEnabled}
          totpSetup={c.totpSetup}
          totpVerifyCode={c.totpVerifyCode}
          setTotpVerifyCode={c.setTotpVerifyCode}
          disableTotpPass={c.disableTotpPass}
          setDisableTotpPass={c.setDisableTotpPass}
          disableTotpCode={c.disableTotpCode}
          setDisableTotpCode={c.setDisableTotpCode}
          copiedKey={c.copiedKey}
          copyVal={c.copyVal}
          startTOTPSetup={c.startTOTPSetup}
          enableTOTP={c.enableTOTP}
          disableTOTP={c.disableTOTP}
        />
      );
  }
}
