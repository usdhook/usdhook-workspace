import React, { useMemo, useState } from 'react';
import { IconOverview } from '../../icons';
import { EmptyState } from '../../lib/ui';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';
import {
  FinanceSeriesBucket,
  formatCompactUSD,
  formatUSD,
  ft,
  getSeriesColor,
  parseNum,
} from './financeTypes';

type StackMode = 'total' | 'asset' | 'chain';

type FinanceTrendChartProps = {
  lang: Lang;
  t: AdminStrings;
  series: FinanceSeriesBucket[];
  granularity: 'hour' | 'day' | 'month';
  timezone: string;
};

const W = 640;
const H = 240;
const PAD = { top: 18, right: 44, bottom: 30, left: 54 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

export function FinanceTrendChart({
  lang,
  t,
  series,
  granularity,
  timezone,
}: FinanceTrendChartProps) {
  const [mode, setMode] = useState<StackMode>('total');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const stackKeys = useMemo(() => {
    if (mode === 'total') return ['total'];
    const totals = new Map<string, number>();
    for (const b of series) {
      const map = mode === 'asset' ? b.by_asset : b.by_chain;
      for (const [k, v] of Object.entries(map || {})) {
        totals.set(k, (totals.get(k) || 0) + parseNum(v));
      }
    }
    return Array.from(totals.entries())
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  }, [series, mode]);

  const hasData = useMemo(
    () => series.some((b) => parseNum(b.volume_usd) > 0 || b.order_count > 0),
    [series]
  );

  const maxVol = useMemo(() => {
    let m = 0;
    for (const b of series) {
      const v = parseNum(b.volume_usd);
      if (v > m) m = v;
    }
    return m > 0 ? m * 1.12 : 100;
  }, [series]);

  const maxCount = useMemo(() => {
    let m = 0;
    for (const b of series) {
      if (b.order_count > m) m = b.order_count;
    }
    return m > 0 ? Math.ceil(m * 1.15) : 4;
  }, [series]);

  const granLabel =
    granularity === 'hour'
      ? ft(t, lang, 'finGranHour')
      : granularity === 'month'
        ? ft(t, lang, 'finGranMonth')
        : ft(t, lang, 'finGranDay');

  const n = Math.max(series.length, 1);
  const stepX = PLOT_W / n;
  const barW = Math.max(4, Math.min(28, stepX * 0.58));
  const labelStride = Math.max(1, Math.ceil(n / 7));

  const linePoints = series
    .map((b, i) => {
      const cx = PAD.left + i * stepX + stepX / 2;
      const cy = PAD.top + PLOT_H - (b.order_count / maxCount) * PLOT_H;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  const hovered = hoverIdx !== null ? series[hoverIdx] : null;
  const tooltipOnLeft = hoverIdx !== null && hoverIdx > series.length * 0.6;

  return (
    <div className="panel">
      <div className="panel-header panel-header-wrap">
        <div>
          <h3 className="panel-title">{ft(t, lang, 'finTrendTitle')}</h3>
          <div className="panel-subtitle">
            {ft(t, lang, 'finTrendSub')
              .replace('{g}', granLabel)
              .replace('{tz}', timezone || 'UTC')}
          </div>
        </div>
        <div className="fin-mode-tabs" role="tablist">
          {(['total', 'asset', 'chain'] as StackMode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`fin-mode-tab${mode === m ? ' active' : ''}`}
              onClick={() => setMode(m)}
            >
              {m === 'total'
                ? ft(t, lang, 'finModeTotal')
                : m === 'asset'
                  ? ft(t, lang, 'finModeAsset')
                  : ft(t, lang, 'finModeChain')}
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <EmptyState
          icon={<IconOverview size={20} />}
          title={ft(t, lang, 'finTrendEmptyTitle')}
          description={ft(t, lang, 'finTrendEmptyDesc')}
        />
      ) : (
        <div className="fin-chart-body">
          <div className="fin-svg-wrap" onMouseLeave={() => setHoverIdx(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} className="fin-svg" role="img" aria-label={ft(t, lang, 'finTrendTitle')}>
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = PAD.top + PLOT_H * (1 - ratio);
                return (
                  <g key={ratio}>
                    <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y} className="fin-grid-line" />
                    <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" className="fin-axis-text">
                      {formatCompactUSD(maxVol * ratio)}
                    </text>
                    <text x={W - PAD.right + 8} y={y + 3.5} textAnchor="start" className="fin-axis-text">
                      {Math.round(maxCount * ratio)}
                    </text>
                  </g>
                );
              })}

              {series.map((b, i) => {
                const slotX = PAD.left + i * stepX;
                const barX = slotX + (stepX - barW) / 2;
                let accY = PAD.top + PLOT_H;

                const segments =
                  mode === 'total'
                    ? [{ key: 'total', val: parseNum(b.volume_usd), color: 'var(--primary)' }]
                    : stackKeys.map((k, kIdx) => {
                        const map = mode === 'asset' ? b.by_asset : b.by_chain;
                        return { key: k, val: parseNum(map?.[k]), color: getSeriesColor(k, kIdx) };
                      });

                return (
                  <g
                    key={b.bucket_key}
                    onMouseEnter={() => setHoverIdx(i)}
                    onClick={() => setHoverIdx(i)}
                  >
                    {hoverIdx === i && (
                      <rect x={slotX} y={PAD.top} width={stepX} height={PLOT_H} className="fin-bar-hover-col" />
                    )}
                    {segments.map((seg) => {
                      if (seg.val <= 0) return null;
                      const segH = Math.max(1.5, (seg.val / maxVol) * PLOT_H);
                      accY -= segH;
                      return (
                        <rect
                          key={seg.key}
                          x={barX}
                          y={accY}
                          width={barW}
                          height={segH}
                          rx={2}
                          fill={seg.color}
                        />
                      );
                    })}
                    {i % labelStride === 0 && (
                      <text x={slotX + stepX / 2} y={H - 8} textAnchor="middle" className="fin-axis-text">
                        {b.label}
                      </text>
                    )}
                    <rect x={slotX} y={PAD.top} width={stepX} height={PLOT_H} fill="transparent" />
                  </g>
                );
              })}

              {series.length > 1 && <polyline points={linePoints} className="fin-count-line" />}
              {series.map((b, i) => {
                const cx = PAD.left + i * stepX + stepX / 2;
                const cy = PAD.top + PLOT_H - (b.order_count / maxCount) * PLOT_H;
                return (
                  <circle
                    key={`pt-${b.bucket_key}`}
                    cx={cx}
                    cy={cy}
                    r={hoverIdx === i ? 4 : 2.5}
                    className="fin-count-dot"
                  />
                );
              })}
            </svg>

            {hovered && (
              <div
                className="fin-tooltip"
                style={{ left: tooltipOnLeft ? '12px' : undefined, right: tooltipOnLeft ? undefined : '12px' }}
              >
                <div className="fin-tooltip-title">{hovered.label}</div>
                <div className="fin-tooltip-row">
                  <span className="text-muted">USD</span>
                  <span className="mono font-semibold">{formatUSD(hovered.volume_usd)}</span>
                </div>
                <div className="fin-tooltip-row">
                  <span className="text-muted">{ft(t, lang, 'finThOrderCount')}</span>
                  <span className="mono font-semibold">{hovered.order_count}</span>
                </div>
                {mode !== 'total' &&
                  stackKeys.map((k) => {
                    const map = mode === 'asset' ? hovered.by_asset : hovered.by_chain;
                    const v = parseNum(map?.[k]);
                    if (v <= 0) return null;
                    return (
                      <div className="fin-tooltip-row" key={k}>
                        <span className="text-secondary">{k.toUpperCase()}</span>
                        <span className="mono">{formatUSD(v)}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="fin-legend">
            {mode === 'total' ? (
              <span className="fin-legend-item">
                <span className="fin-swatch" style={{ background: 'var(--primary)' }} />
                USD
              </span>
            ) : (
              stackKeys.map((k, idx) => (
                <span className="fin-legend-item" key={k}>
                  <span className="fin-swatch" style={{ background: getSeriesColor(k, idx) }} />
                  {k.toUpperCase()}
                </span>
              ))
            )}
            <span className="fin-legend-item">
              <span className="fin-swatch-line" />
              {ft(t, lang, 'finThOrderCount')}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
