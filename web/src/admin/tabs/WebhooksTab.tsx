import React from 'react';
import { EmptyState, StatusBadge } from '../../lib/ui';
import { IconRefresh, IconWebhook } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';

type WebhooksTabProps = {
  lang: Lang;
  t: AdminStrings;
  demoMode: boolean;
  webhooks: any[];
  selectedRowIdx: number;
  setSelectedRowIdx: (i: number) => void;
  setInspectedWebhook: (w: any) => void;
  pendingIds: Set<string>;
  resendWebhook: (whID: string) => void;
};

export function WebhooksTab({
  lang,
  t,
  demoMode,
  webhooks,
  selectedRowIdx,
  setSelectedRowIdx,
  setInspectedWebhook,
  pendingIds,
  resendWebhook,
}: WebhooksTabProps) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{t.titleWebhooks} ({webhooks.length})</h3>
          <div className="panel-subtitle">{t.webhooksSub}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.thEvent}</th>
              <th>{t.thOrderId}</th>
              <th>{t.thTargetUrl}</th>
              <th>{t.thStatusHttp}</th>
              <th>{t.thTries}</th>
              <th>{t.thError}</th>
              <th>{t.thActions}</th>
            </tr>
          </thead>
          <tbody>
            {webhooks.map((w, idx) => (
              <tr
                key={w.ID}
                className={`row-clickable${selectedRowIdx === idx ? ' row-selected' : ''}`}
                onClick={() => {
                  setSelectedRowIdx(idx);
                  setInspectedWebhook(w);
                }}
              >
                <td className="mono text-sm">{w.EventType}</td>
                <td className="mono text-sm">{w.OrderID}</td>
                <td className="mono cell-truncate-240">{w.TargetURL}</td>
                <td>
                  <StatusBadge status={w.Status} lang={lang} suffix={w.LastHTTPStatus ? `· ${w.LastHTTPStatus}` : undefined} />
                </td>
                <td className="mono">{w.AttemptCount}</td>
                <td className="cell-truncate-220 text-muted text-sm">{w.LastError || '-'}</td>
                <td onClick={(e) => e.stopPropagation()}>
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={demoMode || pendingIds.has(`wh-${w.ID}`)}
                    onClick={() => resendWebhook(w.ID)}
                  >
                    {pendingIds.has(`wh-${w.ID}`) ? <IconRefresh size={12} className="spin" /> : null}
                    {t.resend}
                  </button>
                </td>
              </tr>
            ))}
            {webhooks.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    icon={<IconWebhook size={20} />}
                    title={t.webhooksEmptyTitle}
                    description={t.webhooksEmptyDesc}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
