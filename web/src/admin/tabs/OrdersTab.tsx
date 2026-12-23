import React from 'react';
import { EmptyState, RowActionItem, RowActionMenu, StatusBadge } from '../../lib/ui';
import { ChainDot, IconExternal, IconReceipt, IconSearch } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';

type OrdersTabProps = {
  lang: Lang;
  t: AdminStrings;
  demoMode: boolean;
  orders: any[];
  ordersTotal: number;
  projects: any[];
  orderProjectId: string;
  setOrderProjectId: (v: string) => void;
  orderQuery: string;
  setOrderQuery: (v: string) => void;
  orderStatus: string;
  setOrderStatus: (v: string) => void;
  orderOffset: number;
  setOrderOffset: (v: number) => void;
  orderLimit: number;
  orderSearchRef: React.RefObject<HTMLInputElement | null>;
  selectedRowIdx: number;
  setSelectedRowIdx: (i: number) => void;
  pendingIds: Set<string>;
  fetchOrders: (q?: string, st?: string, off?: number, projId?: string) => void;
  openOrderDrawer: (o: any) => void;
  markOrderPaid: (o: any) => void;
  cancelOrder: (o: any) => void;
  onOpenTestOrder: () => void;
};

export function OrdersTab({
  lang,
  t,
  demoMode,
  orders,
  ordersTotal,
  projects,
  orderProjectId,
  setOrderProjectId,
  orderQuery,
  setOrderQuery,
  orderStatus,
  setOrderStatus,
  orderOffset,
  setOrderOffset,
  orderLimit,
  orderSearchRef,
  selectedRowIdx,
  setSelectedRowIdx,
  pendingIds,
  fetchOrders,
  openOrderDrawer,
  markOrderPaid,
  cancelOrder,
  onOpenTestOrder,
}: OrdersTabProps) {
  return (
    <div className="panel">
      <div className="panel-header panel-header-wrap">
        <div>
          <h3 className="panel-title">{t.titleOrders} ({ordersTotal})</h3>
          <div className="panel-subtitle">{t.ordersSub}</div>
        </div>
        <div className="orders-filter-bar">
          <input
            ref={orderSearchRef}
            className="input orders-search-input"
            value={orderQuery}
            onChange={(e) => setOrderQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setOrderOffset(0);
                fetchOrders(orderQuery, orderStatus, 0, orderProjectId);
              }
            }}
            placeholder={t.searchPlaceholder}
          />
          {projects.length > 1 && (
            <select
              className="select orders-filter-select"
              value={orderProjectId}
              onChange={(e) => {
                const next = e.target.value;
                setOrderProjectId(next);
                setOrderOffset(0);
                fetchOrders(orderQuery, orderStatus, 0, next);
              }}
            >
              <option value="">{t.allProjects}</option>
              {projects.map((p) => (
                <option key={p.ID} value={p.ID}>{p.Name}</option>
              ))}
            </select>
          )}
          <select
            className="select orders-filter-select"
            value={orderStatus}
            onChange={(e) => {
              const next = e.target.value;
              setOrderStatus(next);
              setOrderOffset(0);
              fetchOrders(orderQuery, next, 0, orderProjectId);
            }}
          >
            <option value="all">{t.allStatus}</option>
            <option value="pending">{t.statusPending}</option>
            <option value="detected">{t.statusDetected}</option>
            <option value="confirming">{t.statusConfirming}</option>
            <option value="paid">{t.statusPaid}</option>
            <option value="overpaid">{t.statusOverpaid}</option>
            <option value="underpaid">{t.statusUnderpaid}</option>
            <option value="expired">{t.statusExpired}</option>
            <option value="cancelled">{t.statusCancelled}</option>
          </select>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setOrderOffset(0);
              fetchOrders(orderQuery, orderStatus, 0, orderProjectId);
            }}
          >
            {t.searchBtn}
          </button>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.thOrderId}</th>
              <th>{t.thMerchantOrder}</th>
              <th>{t.thFiat}</th>
              <th>{t.thChainAsset}</th>
              <th>{t.thExpected}</th>
              <th>{t.thStatus}</th>
              <th>{t.thActions}</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o, idx) => {
              const isTerminal = o.Status === 'paid' || o.Status === 'overpaid' || o.Status === 'cancelled';
              const canCancel = o.Status === 'created' || o.Status === 'pending';
              const menuItems: RowActionItem[] = [
                { id: 'inspect', label: t.inspect, onClick: () => openOrderDrawer(o) },
              ];
              if (!isTerminal) {
                menuItems.push({
                  id: 'mark-paid',
                  label: t.markPaid,
                  disabled: demoMode || pendingIds.has(`paid-${o.ID}`),
                  onClick: () => markOrderPaid(o),
                });
              }
              if (canCancel) {
                menuItems.push({
                  id: 'cancel',
                  label: t.cancelOrder,
                  danger: true,
                  disabled: demoMode,
                  onClick: () => cancelOrder(o),
                });
              }
              return (
                <tr
                  key={o.ID}
                  className={`row-clickable${selectedRowIdx === idx ? ' row-selected' : ''}`}
                  onClick={() => {
                    setSelectedRowIdx(idx);
                    openOrderDrawer(o);
                  }}
                >
                  <td className="mono text-sm">{o.ID}</td>
                  <td className="font-medium">{o.MerchantOrderID}</td>
                  <td className="mono">{o.FiatAmount} {o.FiatCurrency}</td>
                  <td>
                    {o.Chain ? (
                      <span className="inline-flex-gap-6">
                        <ChainDot chain={o.Chain} /> {o.Chain.toUpperCase()} / {o.Asset}
                      </span>
                    ) : (
                      <span className="text-muted">{t.awaitSelect}</span>
                    )}
                  </td>
                  <td className="mono font-semibold">{o.ExpectedAmount || '-'}</td>
                  <td><StatusBadge status={o.Status} lang={lang} /></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions">
                      <a
                        href={`/checkout/${o.CheckoutToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-ghost btn-sm btn-no-underline"
                      >
                        {t.openCheckout} <IconExternal size={12} />
                      </a>
                      <RowActionMenu items={menuItems} ariaLabel={t.moreActions} />
                    </div>
                  </td>
                </tr>
              );
            })}
            {orders.length === 0 && (
              <tr>
                <td colSpan={7}>
                  {orderQuery.trim() || orderStatus !== 'all' || orderProjectId ? (
                    <EmptyState
                      icon={<IconSearch size={20} />}
                      title={t.ordersNoMatchTitle}
                      description={t.ordersNoMatchDesc}
                      action={{
                        label: t.ordersClearFilters,
                        onClick: () => {
                          setOrderQuery('');
                          setOrderStatus('all');
                          setOrderProjectId('');
                          setOrderOffset(0);
                          void fetchOrders('', 'all', 0, '');
                        },
                      }}
                    />
                  ) : (
                    <EmptyState
                      icon={<IconReceipt size={20} />}
                      title={t.ordersEmptyTitle}
                      description={t.ordersEmptyDesc}
                      action={!demoMode ? { label: t.ctaTestOrder, onClick: onOpenTestOrder } : undefined}
                    />
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="orders-pagination">
        <span className="pagination-summary">
          {ordersTotal > 0 ? `${orderOffset + 1} – ${Math.min(orderOffset + orders.length, ordersTotal)} / ${ordersTotal}` : '0 / 0'}
        </span>
        <div className="flex-gap-8">
          <button
            className="btn btn-secondary btn-sm"
            disabled={orderOffset === 0}
            onClick={() => {
              const next = Math.max(0, orderOffset - orderLimit);
              setOrderOffset(next);
              fetchOrders(orderQuery, orderStatus, next, orderProjectId);
            }}
          >
            {t.prevPage}
          </button>
          <button
            className="btn btn-secondary btn-sm"
            disabled={orderOffset + orderLimit >= ordersTotal}
            onClick={() => {
              const next = orderOffset + orderLimit;
              setOrderOffset(next);
              fetchOrders(orderQuery, orderStatus, next, orderProjectId);
            }}
          >
            {t.nextPage}
          </button>
        </div>
      </div>
    </div>
  );
}
