import React, { Suspense, lazy } from 'react';
import { CheckoutSkeleton } from './lib/ui';
import { CountdownText } from './lib/utils';
import {
  ChainDot,
  IconAlert,
  IconCheck,
  IconClock,
  IconCopy,
  IconLogo,
  IconMoon,
  IconRefresh,
  IconSun,
} from './icons';
import { toDemoLang } from './checkout/i18n';
import { LanguageSelect } from './checkout/LanguageSelect';
import { PaymentStage } from './checkout/PaymentStage';
import { ConfirmingPanel, PaidPanel, TerminalAlertPanels } from './checkout/StatusPanels';
import type { CheckoutChannel, CheckoutState } from './checkout/types';
import { useCheckoutController } from './checkout/useCheckoutController';

export type { CheckoutChannel, CheckoutState };

const DemoCheckoutPanel = lazy(() =>
  import('./DemoComponents').then((m) => ({ default: m.DemoCheckoutPanel }))
);

function renderAmountWithTail(amountStr: string) {
  const dotIdx = amountStr.indexOf('.');
  if (dotIdx === -1) return <span>{amountStr}</span>;
  const frac = amountStr.slice(dotIdx + 1);
  if (frac.length > 2) {
    return (
      <span>
        {amountStr.slice(0, dotIdx + 3)}
        <span className="amount-tail-highlight">{frac.slice(2)}</span>
      </span>
    );
  }
  return (
    <span>
      {amountStr.slice(0, dotIdx + 1)}
      <span className="amount-tail-highlight">{frac}</span>
    </span>
  );
}

export default function CheckoutPage({
  token,
  theme,
  onToggleTheme,
  demoMode = false,
  onSyncDemoLang,
}: {
  token: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  demoMode?: boolean;
  onSyncDemoLang?: (lang: 'zh' | 'en') => void;
}) {
  const c = useCheckoutController(token, onSyncDemoLang);
  const { t, state, error } = c;

  if (error && !state) {
    return (
      <div className="checkout-canvas">
        <div className="checkout-shell">
          <div className="checkout-card checkout-error-card">
            <div className="checkout-error-icon">
              <IconAlert size={20} />
            </div>
            <h3 className="checkout-error-title">{t.checkoutError}</h3>
            <p className="checkout-error-desc">{error}</p>
            <button className="btn btn-secondary btn-sm" onClick={c.retryConnection}>
              <IconRefresh size={13} /> {t.retryBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!state) {
    return <CheckoutSkeleton />;
  }

  const rawChannels = state.available_channels || [];
  const channels = c.lastUsedChannel
    ? [...rawChannels].sort((a, b) => {
        const aMatch = `${a.chain}:${a.asset}` === c.lastUsedChannel ? 0 : 1;
        const bMatch = `${b.chain}:${b.asset}` === c.lastUsedChannel ? 0 : 1;
        return aMatch - bMatch;
      })
    : rawChannels;

  const isLocallyExpired =
    (state.status === 'created' || state.status === 'pending') &&
    (c.locallyExpired ||
      (typeof c.deadlineMs === 'number'
        ? c.deadlineMs <= Date.now()
        : (state.remaining_seconds || 0) <= 0));
  const isPayable = (state.status === 'created' || state.status === 'pending') && !isLocallyExpired;
  const isCancelled = state.status === 'cancelled';
  const isUnderpaid = state.status === 'underpaid';
  const isExpired = state.status === 'expired' || isLocallyExpired;
  const isConfirming = state.status === 'detected' || state.status === 'confirming';
  const isPaid = state.status === 'paid' || state.status === 'overpaid';
  const stepConfirming = isConfirming || Boolean(c.walletTxHash);
  const merchantTitle = state.project_name || 'USDHook';
  const networkDisplay = state.chain_name
    ? state.token_standard
      ? `${state.chain_name} (${state.token_standard})`
      : state.chain_name
    : state.chain.toUpperCase();
  const contractTail =
    state.contract_address && state.contract_address.length > 6
      ? `...${state.contract_address.slice(-6)}`
      : state.contract_address || '';
  const activeWalletDetected =
    state.chain_family === 'tron' ? c.hasTronWallet : state.chain_family === 'solana' ? false : c.hasEVMWallet;

  return (
    <div className="checkout-canvas">
      <div className="checkout-shell">
        <div className="checkout-card">
          <div className="checkout-header">
            <div className="checkout-merchant">
              {state.project_name ? (
                <div className="merchant-avatar">{merchantTitle.slice(0, 1).toUpperCase()}</div>
              ) : (
                <IconLogo size={34} />
              )}
              <div className="min-w-0">
                <div className="checkout-merchant-name">{merchantTitle}</div>
                <div className="mono checkout-order-id">{state.order_id}</div>
              </div>
            </div>
            <div className="checkout-header-tools">
              {isPayable && (
                <span className="badge badge-neutral mono">
                  <IconClock size={12} />
                  <CountdownText
                    expiresAt={state.expires_at}
                    deadlineMs={c.deadlineMs}
                    fallbackSeconds={state.remaining_seconds}
                    active={isPayable}
                    onExpire={c.handleLocalExpire}
                  />
                </span>
              )}
              <LanguageSelect lang={c.lang} onChange={c.handleLangChange} ariaLabel={t.switchLanguage} />
              <button className="btn btn-ghost btn-sm btn-icon-compact" onClick={onToggleTheme} aria-label="Toggle theme">
                {theme === 'light' ? <IconMoon size={14} /> : <IconSun size={14} />}
              </button>
            </div>
          </div>

          <div className="checkout-amount-banner">
            <div className="min-w-0">
              <div className="checkout-fiat">
                {t.fiatLabel} · {state.fiat_amount} {state.fiat_currency}
              </div>
              {state.expected_amount && state.asset ? (
                <div className="checkout-crypto mono" dir="ltr">
                  {renderAmountWithTail(state.expected_amount)}
                  <span className="checkout-crypto-unit">{state.asset}</span>
                </div>
              ) : (
                <div className="checkout-amount-placeholder">
                  {c.selectingChannel ? t.switchingNet : t.selectNet}
                </div>
              )}
            </div>
            {isPayable && state.expected_amount && (
              <button className="btn btn-secondary btn-sm" onClick={() => c.copyText('amount', state.expected_amount)}>
                {c.copied === 'amount' ? <IconCheck size={14} /> : <IconCopy size={14} />}
                {c.copied === 'amount' ? t.copied : t.copyAmount}
              </button>
            )}
            {isPayable && state.expected_amount && (
              <div className="checkout-amount-tip">
                <IconAlert size={13} />
                <span>{t.amountQuickTip}</span>
              </div>
            )}
          </div>

          <div className="checkout-body">
            {!isExpired && !isCancelled && !isUnderpaid && (
              <div className="stepper">
                <div className={`step-item ${stepConfirming || isPaid ? 'done' : 'active'}`}>
                  <div className="step-bar" />
                  <span className="step-label">{t.step1}</span>
                </div>
                <div className={`step-item ${isPaid ? 'done' : stepConfirming ? 'active' : ''}`}>
                  <div className="step-bar" />
                  <span className="step-label">{t.step2}</span>
                </div>
                <div className={`step-item ${isPaid ? 'done' : ''}`}>
                  <div className="step-bar" />
                  <span className="step-label">{t.step3}</span>
                </div>
              </div>
            )}

            {isPayable && (
              <div>
                <div className="checkout-section-label">{t.selectNet}</div>
                {channels.length > 0 ? (
                  <div className="channel-pills">
                    {channels.map((ch) => {
                      const active = c.optimisticChannel
                        ? c.optimisticChannel.chain === ch.chain && c.optimisticChannel.asset === ch.asset
                        : state.chain === ch.chain && state.asset === ch.asset;
                      const isLastUsed = c.lastUsedChannel === `${ch.chain}:${ch.asset}` && channels.length > 1;
                      return (
                        <button
                          key={`${ch.chain}-${ch.asset}`}
                          className={`channel-pill ${active ? 'active' : ''}`}
                          disabled={c.selectingChannel || c.walletBusy}
                          onClick={() => c.selectChannel(ch.chain, ch.asset)}
                        >
                          <ChainDot chain={ch.chain} />
                          <span>{ch.label}</span>
                          {isLastUsed && !active && (
                            <span className="channel-last-used">· {t.lastUsed}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="callout callout-warn">
                    <IconAlert size={15} />
                    <span>{t.noWallets}</span>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="callout callout-danger">
                <IconAlert size={15} />
                <span>{error}</span>
              </div>
            )}

            {isPayable && state.receive_address && (
              <PaymentStage
                state={state}
                t={t}
                merchantTitle={merchantTitle}
                networkDisplay={networkDisplay}
                contractTail={contractTail}
                payMode={c.payMode}
                setPayMode={c.setPayMode}
                activeWalletDetected={activeWalletDetected}
                selectingChannel={c.selectingChannel}
                copied={c.copied}
                copyText={c.copyText}
                walletBusy={c.walletBusy}
                walletErr={c.walletErr}
                walletTxHash={c.walletTxHash}
                onPayWithWallet={c.payWithWallet}
                connMode={c.connMode}
                onRetryConnection={c.retryConnection}
              />
            )}

            {isConfirming && <ConfirmingPanel state={state} t={t} />}
            {isPaid && (
              <PaidPanel
                state={state}
                t={t}
                lang={c.lang}
                demoMode={demoMode}
                copied={c.copied}
                copyText={c.copyText}
              />
            )}
            <TerminalAlertPanels
              state={state}
              t={t}
              lang={c.lang}
              isUnderpaid={isUnderpaid}
              isExpired={isExpired}
              isCancelled={isCancelled}
              copied={c.copied}
              copyText={c.copyText}
            />
          </div>
        </div>

        {demoMode && (
          <Suspense fallback={null}>
            <DemoCheckoutPanel orderId={state.order_id} checkoutToken={token} orderStatus={state.status} lang={toDemoLang(c.lang)} />
          </Suspense>
        )}

        <div className="checkout-footer">
          <IconLogo size={16} />
          <span>{t.trustFooter}</span>
        </div>
      </div>
    </div>
  );
}
