import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AssetIcon, ChainAssetBadge, ChainIcon } from '../components/cryptoIcons';
import { CollapsibleSection } from '../lib/ui';
import { safeHttpUrl } from '../lib/utils';
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconExternal,
  IconQr,
  IconRefresh,
  IconShield,
  IconWallet,
  IconWifiOff,
} from '../icons';
import type { CheckoutStrings } from './i18n';
import type { CheckoutState, PayMode, QrMode } from './types';
import { buildPaymentURI, getMobileWalletLinks } from './wallet';

function renderContractAddress(addr: string) {
  if (!addr || addr.length <= 14) return addr;
  const head = addr.slice(0, 6);
  const mid = addr.slice(6, -6);
  const tail = addr.slice(-6);
  return (
    <>
      <strong className="contract-addr-head">{head}</strong>
      <span className="contract-addr-mid">{mid}</span>
      <strong className="contract-addr-tail">{tail}</strong>
    </>
  );
}

type PaymentStageProps = {
  state: CheckoutState;
  t: CheckoutStrings;
  merchantTitle: string;
  networkDisplay: string;
  contractTail: string;
  payMode: PayMode;
  setPayMode: (m: PayMode) => void;
  activeWalletDetected: boolean;
  selectingChannel: boolean;
  copied: string;
  copyText: (key: string, val: string) => void;
  walletBusy: boolean;
  walletErr: string;
  walletTxHash: string;
  onPayWithWallet: () => void;
  connMode: 'live' | 'polling' | 'offline';
  onRetryConnection: () => void;
};

export function PaymentStage({
  state,
  t,
  merchantTitle,
  networkDisplay,
  contractTail,
  payMode,
  setPayMode,
  activeWalletDetected,
  selectingChannel,
  copied,
  copyText,
  walletBusy,
  walletErr,
  walletTxHash,
  onPayWithWallet,
  connMode,
  onRetryConnection,
}: PaymentStageProps) {
  const [qrMode, setQrMode] = useState<QrMode>('address');
  const paymentURI = buildPaymentURI(state, merchantTitle);
  const activeQrValue = qrMode === 'uri' && paymentURI ? paymentURI : state.receive_address;
  const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
  const mobileLinks = pageUrl ? getMobileWalletLinks(state, pageUrl, merchantTitle) : [];

  const contractDisclosure = state.contract_address ? (
    <CollapsibleSection
      title={
        <span className="inline-flex-gap-6">
          <IconShield size={13} />
          <span>{t.contractSummaryPrefix}</span>
          <code className="mono contract-tail-code">{contractTail}</code>
        </span>
      }
      summary={
        <span className="crypto-inline">
          <AssetIcon asset={state.asset} size={14} />
          <span>{`${state.asset}${state.token_standard ? ` · ${state.token_standard}` : ''}`}</span>
        </span>
      }
    >
      <div className="copy-field copy-field-subtle">
        <div className="min-w-0">
          <div className="copy-field-label">{t.tokenContract}</div>
          <div className="copy-field-val mono text-xs">
            {renderContractAddress(state.contract_address)}
          </div>
        </div>
        <div className="copy-field-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => copyText('contract', state.contract_address || '')}>
            {copied === 'contract' ? <IconCheck size={14} /> : <IconCopy size={14} />}
            {copied === 'contract' ? t.copied : t.copyContract}
          </button>
          {safeHttpUrl(state.explorer_token_url) && (
            <a
              href={safeHttpUrl(state.explorer_token_url)}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm btn-icon-compact"
              title={t.verifyExplorer}
            >
              <IconExternal size={13} />
            </a>
          )}
        </div>
      </div>
      {state.asset === 'USDT0' && <div className="checkout-usdt0-hint">{t.usdt0Hint}</div>}
    </CollapsibleSection>
  ) : null;

  return (
    <div className={`payment-stage${selectingChannel ? ' checkout-stage-syncing' : ''}`}>
      <div className="segmented">
        <button className={payMode === 'transfer' ? 'active' : ''} onClick={() => setPayMode('transfer')}>
          <IconQr size={15} />
          <span>{t.modeTransfer}</span>
        </button>
        <button className={payMode === 'wallet' ? 'active' : ''} onClick={() => setPayMode('wallet')}>
          <IconWallet size={15} />
          <span>{t.modeWallet}</span>
          {activeWalletDetected && (
            <span className="badge badge-success segmented-badge segmented-badge-xs">
              {t.walletDetected}
            </span>
          )}
        </button>
      </div>

      {payMode === 'transfer' ? (
        <>
          <div className="qr-stage">
            <div className="qr-frame">
              <QRCodeSVG value={activeQrValue} size={172} />
            </div>
            <div className="qr-scan-hint">
              {qrMode === 'uri' && paymentURI ? t.qrAutoFillHint : t.scanHint}
            </div>
            {paymentURI && (
              <button
                type="button"
                className="btn-link qr-mode-toggle"
                onClick={() => setQrMode((m) => (m === 'address' ? 'uri' : 'address'))}
              >
                {qrMode === 'address' ? t.qrSwitchToUri : t.qrSwitchToAddr}
              </button>
            )}
          </div>

          <div className="copy-field">
            <div className="min-w-0">
              <div className="copy-field-label copy-field-label-flex">
                <ChainIcon chain={state.chain} size={16} />
                <span>{t.depositAddr} ({networkDisplay})</span>
              </div>
              <div className="copy-field-val mono">{state.receive_address}</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => copyText('addr', state.receive_address)}>
              {copied === 'addr' ? <IconCheck size={14} /> : <IconCopy size={14} />}
              {copied === 'addr' ? t.copied : t.copyAddr}
            </button>
          </div>

          {contractDisclosure}
        </>
      ) : state.chain_family === 'solana' ? (
        <div className="qr-stage qr-stage-stretch">
          <div className="wallet-stage-desc">{t.solanaPayDesc}</div>
          <div className="flex-center">
            <div className="qr-frame">
              <QRCodeSVG value={paymentURI || state.receive_address} size={172} />
            </div>
          </div>
          {paymentURI && (
            <a href={paymentURI} className="btn btn-primary btn-lg btn-full btn-no-underline">
              <IconWallet size={16} />
              {t.connectAndPaySolana}
            </a>
          )}
          {mobileLinks.length > 0 && (
            <div className="mobile-deeplinks">
              <div className="mobile-deeplinks-title">{t.mobileDeepLinkTitle}</div>
              <div className="mobile-deeplinks-list">
                {mobileLinks.map((lnk) => (
                  <a key={lnk.id} href={lnk.href} className="btn btn-secondary btn-sm btn-no-underline">
                    {lnk.label} <IconExternal size={12} />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="qr-stage qr-stage-stretch">
          <div className="wallet-stage-desc">{t.walletDesc}</div>
          <div className="copy-field copy-field-surface">
            <div className="min-w-0">
              <div className="copy-field-label">
                <ChainAssetBadge chain={state.chain} chainLabel={networkDisplay} asset={state.asset} size={15} />
              </div>
              <div className="copy-field-val mono text-sm">{state.receive_address}</div>
            </div>
          </div>
          {contractDisclosure}
          <button className="btn btn-primary btn-lg btn-full" disabled={walletBusy} onClick={onPayWithWallet}>
            <IconWallet size={16} />
            {walletBusy
              ? t.walletPaying
              : state.chain_family === 'tron'
                ? t.connectAndPayTron
                : t.connectAndPayEVM}
          </button>
          {mobileLinks.length > 0 && (
            <div className="mobile-deeplinks">
              <div className="mobile-deeplinks-title">{t.mobileDeepLinkTitle}</div>
              <div className="mobile-deeplinks-list">
                {mobileLinks.map((lnk) => (
                  <a key={lnk.id} href={lnk.href} className="btn btn-secondary btn-sm btn-no-underline">
                    {lnk.label} <IconExternal size={12} />
                  </a>
                ))}
              </div>
            </div>
          )}
          {walletErr && (
            <div className="callout callout-warn callout-between">
              <span className="inline-flex-gap-8">
                <IconAlert size={15} />
                <span>{walletErr}</span>
              </span>
              <button className="btn btn-secondary btn-sm" onClick={() => setPayMode('transfer')}>
                {t.modeTransfer}
              </button>
            </div>
          )}
          {walletTxHash && (
            <div className="callout callout-success callout-col-sm">
              <strong>{t.walletBroadcasted}</strong>
              <span className="mono tx-hash-text">{walletTxHash}</span>
            </div>
          )}
        </div>
      )}

      {/* Connection / Live Listening Status */}
      <div className={`conn-status conn-status-${connMode}`}>
        {connMode === 'live' && (
          <>
            <span className="pulse-dot" />
            <span>{t.listening}</span>
          </>
        )}
        {connMode === 'polling' && (
          <>
            <IconRefresh size={13} className="spin" />
            <span>{t.connPolling}</span>
          </>
        )}
        {connMode === 'offline' && (
          <>
            <IconWifiOff size={13} />
            <span>{t.connOffline}</span>
            <button className="btn btn-ghost btn-sm btn-retry-inline" onClick={onRetryConnection}>
              {t.retryBtn}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
