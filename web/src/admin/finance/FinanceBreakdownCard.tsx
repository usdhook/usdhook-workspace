import React, { useMemo, useState } from 'react';
import { AssetIcon, ChainIcon } from '../../components/cryptoIcons';
import { IconFolder } from '../../icons';
import { EmptyState } from '../../lib/ui';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';
import {
  FinanceBreakdownItem,
  formatCompactUSD,
  formatUSD,
  ft,
  getSeriesColor,
  parseNum,
} from './financeTypes';

type BreakdownTab = 'chain' | 'asset' | 'project';

type FinanceBreakdownCardProps = {
  lang: Lang;
  t: AdminStrings;
  breakdown: {
    by_chain: FinanceBreakdownItem[];
    by_asset: FinanceBreakdownItem[];
    by_project: FinanceBreakdownItem[];
  };
};

const RADIUS = 58;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function FinanceBreakdownCard({ lang, t, breakdown }: FinanceBreakdownCardProps) {
  const [tab, setTab] = useState<BreakdownTab>('chain');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const items = useMemo(() => {
    const raw =
      tab === 'chain'
        ? breakdown.by_chain
        : tab === 'asset'
          ? breakdown.by_asset
          : breakdown.by_project;
    return (raw || []).filter((it) => parseNum(it.volume_usd) > 0 || it.order_count > 0);
  }, [tab, breakdown]);

  const totalVol = useMemo(
    () => items.reduce((acc, it) => acc + parseNum(it.volume_usd), 0),
    [items]
  );
  const totalOrders = useMemo(
    () => items.reduce((acc, it) => acc + it.order_count, 0),
    [items]
  );

  const slices = useMemo(() => {
    let offset = 0;
    return items.map((it, idx) => {
      const val = parseNum(it.volume_usd);
      const frac = totalVol > 0 ? val / totalVol : 0;
      const len = frac * CIRCUMFERENCE;
      const slice = {
        ...it,
        color: getSeriesColor(it.key, idx),
        dashArray: `${len.toFixed(2)} ${(CIRCUMFERENCE - len).toFixed(2)}`,
        dashOffset: -offset,
      };
      offset += len;
      return slice;
    });
  }, [items, totalVol]);

  const activeItem = hoveredKey ? slices.find((s) => s.key === hoveredKey) : null;

  return (
    <div className="panel">
      <div className="panel-header panel-header-wrap">
        <div>
          <h3 className="panel-title">{ft(t, lang, 'finBreakdownTitle')}</h3>
          <div className="panel-subtitle">{ft(t, lang, 'finBreakdownSub')}</div>
        </div>
        <div className="fin-mode-tabs" role="tablist">
          {(['chain', 'asset', 'project'] as BreakdownTab[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`fin-mode-tab${tab === k ? ' active' : ''}`}
              onClick={() => {
                setTab(k);
                setHoveredKey(null);
              }}
            >
              {k === 'chain'
                ? ft(t, lang, 'finByChain')
                : k === 'asset'
                  ? ft(t, lang, 'finByAsset')
                  : ft(t, lang, 'finByProject')}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<IconFolder size={20} />}
          title={ft(t, lang, 'finBreakdownEmptyTitle')}
          description={ft(t, lang, 'finBreakdownEmptyDesc')}
        />
      ) : (
        <div className="fin-breakdown-body">
          <div className="fin-donut-wrap">
            <svg viewBox="0 0 156 156" className="fin-donut-svg" role="img" aria-label={ft(t, lang, 'finBreakdownTitle')}>
              <circle cx="78" cy="78" r={RADIUS} strokeWidth="18" className="fin-donut-track" />
              <g transform="rotate(-90 78 78)">
                {slices.map((s) => {
                  const isActive = hoveredKey === s.key;
                  const dimmed = hoveredKey !== null && !isActive;
                  return (
                    <circle
                      key={s.key}
                      cx="78"
                      cy="78"
                      r={RADIUS}
                      stroke={s.color}
                      strokeWidth={isActive ? 22 : 18}
                      strokeDasharray={s.dashArray}
                      strokeDashoffset={s.dashOffset}
                      opacity={dimmed ? 0.35 : 1}
                      className="fin-donut-slice"
                      onMouseEnter={() => setHoveredKey(s.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    />
                  );
                })}
              </g>
              <text x="78" y="75" textAnchor="middle" className="fin-donut-center-val">
                {activeItem ? formatCompactUSD(parseNum(activeItem.volume_usd)) : formatCompactUSD(totalVol)}
              </text>
              <text x="78" y="92" textAnchor="middle" className="fin-donut-center-sub">
                {activeItem
                  ? `${activeItem.label.slice(0, 14)} · ${parseNum(activeItem.share_pct).toFixed(1)}%`
                  : ft(t, lang, 'finOrdersCount').replace('{n}', String(totalOrders))}
              </text>
            </svg>
          </div>

          <div className="fin-rank-list">
            {slices.map((s) => {
              const pct = Math.max(0, Math.min(100, parseNum(s.share_pct)));
              return (
                <div
                  key={s.key}
                  className={`fin-rank-item${hoveredKey === s.key ? ' active' : ''}`}
                  onMouseEnter={() => setHoveredKey(s.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  <div className="fin-rank-top">
                    <span className="fin-rank-label">
                      <span className="fin-swatch" style={{ background: s.color }} />
                      {tab === 'chain' && <ChainIcon chain={s.key} size={15} />}
                      {tab === 'asset' && <AssetIcon asset={s.key} size={15} />}
                      <span className="fin-rank-name" title={s.label}>
                        {s.label}
                      </span>
                    </span>
                    <span className="fin-rank-metrics mono">
                      <span className="font-semibold">{formatUSD(s.volume_usd)}</span>
                      <span className="text-muted">({s.order_count})</span>
                      <span className="text-secondary">{pct.toFixed(1)}%</span>
                    </span>
                  </div>
                  <div className="fin-bar-track">
                    <div
                      className="fin-bar-fill"
                      style={{ width: `${pct}%`, background: s.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
