import React from 'react';
import { AssetIcon, ChainAssetBadge } from './cryptoIcons';
import { IconCheck, IconCopy, IconExternal, IconRefresh } from '../icons';
import { Drawer, StatusBadge, UILang } from '../lib/ui';
import { safeHttpUrl } from '../lib/utils';

const DEFAULT_EXPLORER_TX_BASE: Record<string, string> = {
  base: 'https://basescan.org/tx/',
  polygon: 'https://polygonscan.com/tx/',
  arbitrum: 'https://arbiscan.io/tx/',
  bsc: 'https://bscscan.com/tx/',
  ethereum: 'https://etherscan.io/tx/',
  optimism: 'https://optimistic.etherscan.io/tx/',
  tron: 'https://tronscan.org/#/transaction/',
  solana: 'https://solscan.io/tx/',
};

export function OrderDrawer({
  order,
  projectName,
  explorerTxBaseUrl,
  webhooks,
  lang,
  copiedKey,
  demoMode,
  pendingIds,
  onCopy,
  onMarkPaid,
  onCancelOrder,
  onResendWebhook,
  onClose,
}: {
  order: any | null;
  projectName: string;
  explorerTxBaseUrl?: string;
  webhooks: any[];
  lang: UILang;
  copiedKey: string;
  demoMode: boolean;
  pendingIds: Set<string>;
  onCopy: (key: string, val: string) => void;
  onMarkPaid: (o: any) => void;
  onCancelOrder: (o: any) => void;
  onResendWebhook: (whID: string) => void;
  onClose: () => void;
}) {
  if (!order) return null;
  const isZh = lang === 'zh';
  const isTerminal = order.Status === 'paid' || order.Status === 'overpaid' || order.Status === 'cancelled';
  const canCancel = order.Status === 'created' || order.Status === 'pending';
  const relatedWebhooks = webhooks.filter((w) => w.OrderID === order.ID);
  const checkoutPath = `/checkout/${order.CheckoutToken}`;
  const checkoutFullUrl = typeof window !== 'undefined' ? `${window.location.origin}${checkoutPath}` : checkoutPath;
  const txBase = explorerTxBaseUrl || DEFAULT_EXPLORER_TX_BASE[String(order.Chain || '').toLowerCase()] || '';
  const explorerTxHref = order.TxHash && txBase ? safeHttpUrl(`${txBase}${encodeURIComponent(order.TxHash)}`) : undefined;

  return (
    <Drawer
      title={
        <span className="inline-flex-gap-8">
          <span>{isZh ? '订单详情' : 'Order Inspector'}</span>
          <StatusBadge status={order.Status} lang={lang} />
        </span>
      }
      subtitle={<span className="mono">{order.ID}</span>}
      onClose={onClose}
      footer={
        <>
          <a href={checkoutPath} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm btn-no-underline">
            {isZh ? '打开收银台' : 'Open Checkout'} <IconExternal size={12} />
          </a>
          <button className="btn btn-secondary btn-sm" onClick={() => onCopy(`chk-${order.ID}`, checkoutFullUrl)}>
            {copiedKey === `chk-${order.ID}` ? <IconCheck size={13} /> : <IconCopy size={13} />}
            {copiedKey === `chk-${order.ID}` ? (isZh ? '已复制链接' : 'Copied') : isZh ? '复制收银台链接' : 'Copy Link'}
          </button>
          {!isTerminal && (
            <button
              className="btn btn-primary btn-sm"
              disabled={demoMode || pendingIds.has(`paid-${order.ID}`)}
              title={demoMode ? (isZh ? '演示环境只读' : 'Read-only in demo mode') : undefined}
              onClick={() => onMarkPaid(order)}
            >
              {isZh ? '人工确认已付' : 'Mark Paid'}
            </button>
          )}
          {canCancel && (
            <button
              className="btn btn-danger btn-sm"
              disabled={demoMode || pendingIds.has(`cancel-${order.ID}`)}
              title={demoMode ? (isZh ? '演示环境只读' : 'Read-only in demo mode') : undefined}
              onClick={() => onCancelOrder(order)}
            >
              {isZh ? '取消订单' : 'Cancel Order'}
            </button>
          )}
        </>
      }
    >
      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">{isZh ? '所属项目' : 'Project'}</div>
          <div className="kv-value">{projectName}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '商户订单号' : 'Merchant Order ID'}</div>
          <div className="kv-value mono">{order.MerchantOrderID || '-'}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '法币金额' : 'Fiat Amount'}</div>
          <div className="kv-value mono">
            {order.FiatAmount} {order.FiatCurrency}
          </div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '链与币种' : 'Chain / Asset'}</div>
          <div className="kv-value">
            {order.Chain ? (
              <ChainAssetBadge chain={order.Chain} asset={order.Asset} size={16} />
            ) : (
              <span className="text-muted">{isZh ? '待买家选择' : 'Awaiting selection'}</span>
            )}
          </div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '应付金额' : 'Expected Amount'}</div>
          <div className="kv-value mono">
            {order.ExpectedAmount ? (
              <span className="crypto-inline">
                {order.Asset && <AssetIcon asset={order.Asset} size={15} />}
                <span>{order.ExpectedAmount} {order.Asset || ''}</span>
              </span>
            ) : '-'}
          </div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '实付金额' : 'Paid Amount'}</div>
          <div className="kv-value mono">
            {order.PaidAmount ? (
              <span className="crypto-inline">
                {order.Asset && <AssetIcon asset={order.Asset} size={15} />}
                <span>{order.PaidAmount} {order.Asset || ''}</span>
              </span>
            ) : '-'}
          </div>
        </div>
      </div>

      {order.ReceiveAddress && (
        <div className="copy-field">
          <div className="min-w-0">
            <div className="copy-field-label">{isZh ? '收款地址' : 'Deposit Address'}</div>
            <div className="copy-field-val mono text-sm">{order.ReceiveAddress}</div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => onCopy(`addr-${order.ID}`, order.ReceiveAddress)}>
            {copiedKey === `addr-${order.ID}` ? <IconCheck size={13} /> : <IconCopy size={13} />}
          </button>
        </div>
      )}

      {order.TxHash && (
        <div className="copy-field">
          <div className="min-w-0">
            <div className="copy-field-label">
              {isZh ? '链上交易哈希 (TxHash)' : 'Transaction Hash'}
              {typeof order.Confirmations === 'number' && order.RequiredConfirmations ? (
                <span className="mono ml-8">
                  ({order.Confirmations}/{order.RequiredConfirmations} confs)
                </span>
              ) : null}
            </div>
            <div className="copy-field-val mono text-xs">{order.TxHash}</div>
          </div>
          <div className="copy-field-actions">
            <button className="btn btn-secondary btn-sm" onClick={() => onCopy(`tx-${order.ID}`, order.TxHash)}>
              {copiedKey === `tx-${order.ID}` ? <IconCheck size={13} /> : <IconCopy size={13} />}
            </button>
            {explorerTxHref && (
              <a
                href={explorerTxHref}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm btn-icon-compact"
                title={isZh ? '在区块浏览器查看' : 'View on Block Explorer'}
                aria-label={isZh ? '在区块浏览器查看' : 'View on Block Explorer'}
              >
                <IconExternal size={13} />
              </a>
            )}
          </div>
        </div>
      )}

      <div>
        <div className="drawer-section-head">
          <span>{isZh ? `关联回调记录 (${relatedWebhooks.length})` : `Related Webhooks (${relatedWebhooks.length})`}</span>
        </div>
        {relatedWebhooks.length === 0 ? (
          <div className="drawer-empty-box">
            {isZh ? '暂无回调投递记录（订单确认支付后将自动触发）。' : 'No webhook deliveries yet (dispatched automatically once paid).'}
          </div>
        ) : (
          <div className="stack-8">
            {relatedWebhooks.map((w) => (
              <div key={w.ID} className="drawer-webhook-card">
                <div className="drawer-webhook-head">
                  <div className="inline-wrap-6">
                    <span className="mono text-sm font-semibold">{w.EventType}</span>
                    <StatusBadge status={w.Status} lang={lang} suffix={w.LastHTTPStatus ? `· ${w.LastHTTPStatus}` : undefined} />
                  </div>
                  <button
                    className="btn btn-secondary btn-sm btn-xs"
                    disabled={demoMode || pendingIds.has(`wh-${w.ID}`)}
                    onClick={() => onResendWebhook(w.ID)}
                  >
                    <IconRefresh size={11} className={pendingIds.has(`wh-${w.ID}`) ? 'spin' : undefined} />
                    {isZh ? '重发' : 'Resend'}
                  </button>
                </div>
                <div className="mono drawer-webhook-url">{w.TargetURL}</div>
                {w.LastError && <div className="drawer-webhook-err">{w.LastError}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
}

export function WebhookDrawer({
  webhook,
  lang,
  demoMode,
  pendingIds,
  onResend,
  onOpenOrder,
  onClose,
}: {
  webhook: any | null;
  lang: UILang;
  demoMode: boolean;
  pendingIds: Set<string>;
  onResend: (whID: string) => void;
  onOpenOrder: (orderID: string) => void;
  onClose: () => void;
}) {
  if (!webhook) return null;
  const isZh = lang === 'zh';
  return (
    <Drawer
      title={
        <span className="inline-flex-gap-8">
          <span>{isZh ? '回调投递详情' : 'Webhook Delivery'}</span>
          <StatusBadge status={webhook.Status} lang={lang} suffix={webhook.LastHTTPStatus ? `· ${webhook.LastHTTPStatus}` : undefined} />
        </span>
      }
      subtitle={<span className="mono">{webhook.ID}</span>}
      onClose={onClose}
      footer={
        <>
          {webhook.OrderID && (
            <button className="btn btn-secondary btn-sm" onClick={() => onOpenOrder(webhook.OrderID)}>
              {isZh ? '查看关联订单' : 'Inspect Order'}
            </button>
          )}
          <button
            className="btn btn-primary btn-sm"
            disabled={demoMode || pendingIds.has(`wh-${webhook.ID}`)}
            onClick={() => onResend(webhook.ID)}
          >
            <IconRefresh size={12} className={pendingIds.has(`wh-${webhook.ID}`) ? 'spin' : undefined} />
            {isZh ? '重新投递' : 'Resend Delivery'}
          </button>
        </>
      }
    >
      <div className="kv-grid">
        <div className="kv-item">
          <div className="kv-label">{isZh ? '事件类型' : 'Event Type'}</div>
          <div className="kv-value mono">{webhook.EventType}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '关联订单' : 'Order ID'}</div>
          <div className="kv-value mono">{webhook.OrderID || '-'}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">{isZh ? '尝试次数' : 'Attempts'}</div>
          <div className="kv-value mono">{webhook.AttemptCount}</div>
        </div>
        <div className="kv-item">
          <div className="kv-label">HTTP Status</div>
          <div className="kv-value mono">{webhook.LastHTTPStatus || '-'}</div>
        </div>
      </div>
      <div className="kv-item">
        <div className="kv-label">{isZh ? '目标回调 URL' : 'Target URL'}</div>
        <div className="kv-value mono text-sm">{webhook.TargetURL}</div>
      </div>
      {webhook.LastError && (
        <div className="callout callout-danger callout-col-sm">
          <strong>{isZh ? '最近一次错误' : 'Last Error'}</strong>
          <span className="mono text-sm break-word">{webhook.LastError}</span>
        </div>
      )}
    </Drawer>
  );
}
