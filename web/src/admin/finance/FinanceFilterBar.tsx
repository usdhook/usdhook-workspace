import React from 'react';
import { IconDownload } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { ChainConfigItem, Lang } from '../types';
import {
  buildFinanceExportURL,
  FinanceFilters,
  FinanceI18nKey,
  FinancePreset,
  ft,
  resolveLocalTimezone,
} from './financeTypes';

type FinanceFilterBarProps = {
  lang: Lang;
  t: AdminStrings;
  filters: FinanceFilters;
  projects: Array<{ ID: string; Name: string }>;
  chainConfigs: ChainConfigItem[];
  onChange: (patch: Partial<FinanceFilters>) => void;
};

const PRESETS: Array<{ id: FinancePreset; key: FinanceI18nKey }> = [
  { id: 'today', key: 'finPresetToday' },
  { id: 'yesterday', key: 'finPresetYesterday' },
  { id: '7d', key: 'finPreset7d' },
  { id: '30d', key: 'finPreset30d' },
  { id: 'mtd', key: 'finPresetMtd' },
  { id: 'last_month', key: 'finPresetLastMonth' },
  { id: 'custom', key: 'finPresetCustom' },
];

export function FinanceFilterBar({
  lang,
  t,
  filters,
  projects,
  chainConfigs,
  onChange,
}: FinanceFilterBarProps) {
  const localTz = resolveLocalTimezone();

  const assets = React.useMemo(() => {
    const set = new Set<string>();
    for (const ch of chainConfigs) {
      for (const tok of ch.tokens || []) {
        if (tok.symbol) set.add(tok.symbol.toUpperCase());
      }
    }
    if (set.size === 0) {
      set.add('USDT');
      set.add('USDC');
    }
    return Array.from(set).sort();
  }, [chainConfigs]);

  const exportHref = buildFinanceExportURL(filters);

  return (
    <div className="fin-filter-bar">
      <div className="fin-filter-row">
        <div className="fin-preset-group" role="group" aria-label="Date range presets">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`fin-preset-btn${filters.preset === p.id ? ' active' : ''}`}
              onClick={() => onChange({ preset: p.id })}
            >
              {ft(t, lang, p.key)}
            </button>
          ))}
        </div>

        <div className="fin-tz-toggle" role="group" aria-label="Timezone">
          <button
            type="button"
            className={`fin-tz-btn${filters.tzMode === 'local' ? ' active' : ''}`}
            onClick={() => onChange({ tzMode: 'local' })}
            title={localTz}
          >
            {ft(t, lang, 'finTzLocal')}
          </button>
          <button
            type="button"
            className={`fin-tz-btn${filters.tzMode === 'utc' ? ' active' : ''}`}
            onClick={() => onChange({ tzMode: 'utc' })}
            title="UTC"
          >
            {ft(t, lang, 'finTzUtc')}
          </button>
        </div>
      </div>

      <div className="fin-controls-row">
        {filters.preset === 'custom' && (
          <div className="fin-date-group">
            <input
              type="date"
              className="input fin-date-input"
              aria-label={ft(t, lang, 'finFrom')}
              value={filters.from}
              onChange={(e) => onChange({ from: e.target.value })}
            />
            <span className="fin-date-sep">–</span>
            <input
              type="date"
              className="input fin-date-input"
              aria-label={ft(t, lang, 'finTo')}
              value={filters.to}
              onChange={(e) => onChange({ to: e.target.value })}
            />
          </div>
        )}

        <select
          className="select fin-select"
          value={filters.projectId}
          onChange={(e) => onChange({ projectId: e.target.value })}
          aria-label={t.allProjects}
        >
          <option value="">{t.allProjects}</option>
          {projects.map((p) => (
            <option key={p.ID} value={p.ID}>
              {p.Name}
            </option>
          ))}
        </select>

        <select
          className="select fin-select"
          value={filters.chain}
          onChange={(e) => onChange({ chain: e.target.value })}
          aria-label={ft(t, lang, 'finAllChains')}
        >
          <option value="">{ft(t, lang, 'finAllChains')}</option>
          {chainConfigs.map((c) => (
            <option key={c.chain_id} value={c.chain_id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          className="select fin-select"
          value={filters.asset}
          onChange={(e) => onChange({ asset: e.target.value })}
          aria-label={ft(t, lang, 'finAllAssets')}
        >
          <option value="">{ft(t, lang, 'finAllAssets')}</option>
          {assets.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <a
          href={exportHref}
          className="btn btn-secondary btn-sm btn-no-underline fin-export-btn"
        >
          <IconDownload size={14} /> {t.exportCsv}
        </a>
      </div>
    </div>
  );
}
