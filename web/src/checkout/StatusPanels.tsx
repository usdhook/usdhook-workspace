import React, { useEffect, useState } from 'react';
import { safeHttpUrl } from '../lib/utils';
import { IconCheck, IconExternal } from '../icons';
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
}: {
  state: CheckoutState;
  t: CheckoutStrings;
  lang: Lang;
  demoMode: boolean;
}) {
  const isOverpaid = state.status === 'overpaid';
  const safeRedirect = safeHttpUrl(state.redirect_url);
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    if (!safeRedirect || demoMode) return;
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
  }, [safeRedirect, demoMode]);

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
          {!demoMode && countdown > 0 && (
            <div className="paid-countdown">
              {countdown} {t.redirectingIn}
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
}: {
  state: CheckoutState;
  t: CheckoutStrings;
  lang: Lang;
  isUnderpaid: boolean;
  isExpired: boolean;
  isCancelled: boolean;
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
