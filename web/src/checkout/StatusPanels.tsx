import React, { useEffect, useState } from 'react';
import { AssetIcon, ChainIcon, formatChainName } from '../components/cryptoIcons';
import { safeHttpUrl } from '../lib/utils';
import { IconCheck, IconCopy, IconExternal } from '../icons';
import type { CheckoutStrings } from './i18n';
import type { CheckoutState, Lang } from './types';

export function ConfirmingPanel({ state, t }: { state: CheckoutState; t: CheckoutStrings }) {
  const progressPct =
    state.required_confirmations > 0
      ? Math.min(100, Math.round((state.confirmations / state.required_confirmations) * 100))
      : 0;

  return (
    <div className="qr-stage qr-stage-confirming">
      <div className="confirming-header">
        <span className="font-semibold">{t.confirming}</span>
        <span className="badge badge-primary mono">
          {state.confirmations} / {state.required_confirmations}
        </span>
      </div>
      <div className="confirming-progress-track">
        <div className="confirming-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>
      {state.tx_hash && <div className="mono tx-hash-muted">Tx: {state.tx_hash}</div>}
      {safeHttpUrl(state.explorer_tx_url) && (
        <a href={safeHttpUrl(state.explorer_tx_url)} target="_blank" rel="noreferrer" className="explorer-link">
          {t.viewExplorer} <IconExternal size={13} />
        </a>
      )}
    </div>
  );
}

export function PaidPanel({
  state,
  t,
  lang,
  demoMode,
  copied,
  copyText,
}: {
  state: CheckoutState;
  t: CheckoutStrings;
  lang: Lang;
  demoMode: boolean;
  copied?: string;
  copyText?: (key: string, val: string) => void;
}) {
  const isOverpaid = state.status === 'overpaid';
  const safeRedirect = safeHttpUrl(state.redirect_url);
  const [countdown, setCountdown] = useState(5);
  const [redirectCancelled, setRedirectCancelled] = useState(false);

  useEffect(() => {
    setRedirectCancelled(false);
  }, [safeRedirect]);

  useEffect(() => {
    if (!safeRedirect || demoMode || redirectCancelled) return;
    setCountdown(5);
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.location.href = safeRedirect;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [safeRedirect, demoMode, redirectCancelled]);

  const paidAmountDisplay = state.paid_amount && Number(state.paid_amount) > 0
    ? `${state.paid_amount} ${state.asset || ''}`.trim()
    : state.expected_amount && Number(state.expected_amount) > 0
      ? `${state.expected_amount} ${state.asset || ''}`.trim()
      : '';

  return (
    <div className="qr-stage paid-panel">
      <div className="paid-icon-circle">
        <IconCheck size={24} />
      </div>
      <div className="paid-title">{t.paidTitle}</div>
      <div className="paid-sub">{t.paidSub}</div>
      {isOverpaid && state.paid_amount && (
        <div className="callout callout-success paid-overpaid-note">
          <span>
            {lang === 'zh' || lang === 'zh-TW' ? (
              <>
                {t.overpaidNote}（<strong className="mono">{state.paid_amount} {state.asset}</strong>）
              </>
            ) : (
              <>
                {t.overpaidNote} (<strong className="mono">{state.paid_amount} {state.asset}</strong>)
              </>
            )}
          </span>
        </div>
      )}
      {(paidAmountDisplay || state.tx_hash) && (
        <div className="paid-receipt">
          {paidAmountDisplay && (
            <div className="paid-receipt-row">
              <span className="paid-receipt-label">{t.receivedLabel}</span>
              <span className="crypto-pair">
                <span className="crypto-inline">
                  {state.asset && <AssetIcon asset={state.asset} size={14} />}
                  <strong className="mono">{paidAmountDisplay}</strong>
                </span>
                {state.chain && (
                  <>
                    <span className="crypto-pair-sep">·</span>
                    <span className="crypto-inline text-muted">
                      <ChainIcon chain={state.chain} size={13} />
                      <span>{formatChainName(state.chain, state.chain_name)}</span>
                    </span>
                  </>
                )}
              </span>
            </div>
          )}
          {state.tx_hash && (
            <div className="paid-receipt-row">
              <span className="paid-receipt-label">{t.txHashLabel}</span>
              <span className="paid-receipt-tx">
                <span className="mono tx-hash-text">{state.tx_hash}</span>
                {copyText && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-icon-compact"
                    onClick={() => copyText('paid-tx', state.tx_hash)}
                    aria-label={t.copyTx}
                    title={copied === 'paid-tx' ? t.copied : t.copyTx}
                  >
                    {copied === 'paid-tx' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                  </button>
                )}
              </span>
            </div>
          )}
        </div>
      )}
      {safeHttpUrl(state.explorer_tx_url) && (
        <a href={safeHttpUrl(state.explorer_tx_url)} target="_blank" rel="noreferrer" className="explorer-link">
          {t.viewExplorer} <IconExternal size={13} />
        </a>
      )}
      {safeRedirect && (
        <>
          <a href={safeRedirect} className="btn btn-primary btn-lg btn-full btn-no-underline paid-return-btn">
            {t.returnMerchant}
          </a>
          {!demoMode && !redirectCancelled && countdown > 0 && (
            <div className="paid-countdown-row">
              <span className="paid-countdown">
                {countdown} {t.redirectingIn}
              </span>
              <button
                type="button"
                className="btn-link paid-stay-btn"
                onClick={() => setRedirectCancelled(true)}
              >
                {t.stayOnPage}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function TerminalAlertPanels({
  state,
  t,
  isUnderpaid,
  isExpired,
  isCancelled,
  copied,
  copyText,
}: {
  state: CheckoutState;
  t: CheckoutStrings;
  lang: Lang;
  isUnderpaid: boolean;
  isExpired: boolean;
  isCancelled: boolean;
  copied?: string;
  copyText?: (key: string, val: string) => void;
}) {
  return (
    <>
      {isUnderpaid && (
        <div className="callout callout-warn callout-terminal">
          <strong className="callout-terminal-title">{t.underpaidTitle}</strong>
          <span>{t.underpaidHint}</span>
          {state.paid_amount && (
            <div className="mono callout-terminal-meta">
              {t.receivedLabel}: <strong>{state.paid_amount} {state.asset}</strong> /{' '}
              {t.expectedLabel}: <strong>{state.expected_amount} {state.asset}</strong>
            </div>
          )}
          {state.tx_hash && (
            <div className="callout-terminal-tx">
              <span className="mono tx-hash-text">{t.txHashLabel}: {state.tx_hash}</span>
              <div className="callout-terminal-tx-actions">
                {copyText && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => copyText('underpaid-tx', state.tx_hash)}
                  >
                    {copied === 'underpaid-tx' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                    {copied === 'underpaid-tx' ? t.copied : t.copyTx}
                  </button>
                )}
                {safeHttpUrl(state.explorer_tx_url) && (
                  <a href={safeHttpUrl(state.explorer_tx_url)} target="_blank" rel="noreferrer" className="explorer-link">
                    {t.viewExplorer} <IconExternal size={13} />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {isExpired && (
        <div className="callout callout-danger callout-terminal">
          <strong className="callout-terminal-title">{t.expiredTitle}</strong>
          <span>{t.expiredHint}</span>
        </div>
      )}
      {isCancelled && (
        <div className="callout callout-danger callout-terminal">
          <strong className="callout-terminal-title">{t.cancelledTitle}</strong>
          <span>{t.cancelledHint}</span>
        </div>
      )}
    </>
  );
}
