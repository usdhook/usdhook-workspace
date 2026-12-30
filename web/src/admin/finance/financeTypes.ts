import { CHAIN_COLORS } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';

export type FinancePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'mtd'
  | 'last_month'
  | 'custom';

export type FinanceGranularity = 'auto' | 'hour' | 'day' | 'month';

export type FinanceTodaySummary = {
  volume_usd: string;
  order_count: number;
  prev_same_time_usd: string;
  delta_pct: string | null;
  by_asset: Record<string, string>;
};

export type FinancePeriodSummary = {
  from: string;
  to: string;
  timezone: string;
  volume_usd: string;
  order_count: number;
  prev_period_usd: string;
  delta_pct: string | null;
  total_created_orders: number;
  converted_created_orders?: number;
  success_rate_pct: string;
  aov_usd: string;
  by_asset: Record<string, string>;
};

export type FinanceExceptionsSummary = {
  underpaid_count: number;
  underpaid_paid_usd: string;
  underpaid_shortfall_usd: string;
  overpaid_count: number;
  overpaid_excess_usd: string;
  orphan_count: number;
  orphan_volume_usd: string;
};

export type FinanceSeriesBucket = {
  bucket_key: string;
  label: string;
  volume_usd: string;
  order_count: number;
  by_asset: Record<string, string>;
  by_chain: Record<string, string>;
};

export type FinanceBreakdownItem = {
  key: string;
  label: string;
  volume_usd: string;
  order_count: number;
  share_pct: string;
};

export type FinanceWalletTotal = {
  chain: string;
  asset: string;
  receive_address: string;
  volume_usd: string;
  order_count: number;
  last_paid_at: string | null;
};

export type FinanceReport = {
  today: FinanceTodaySummary;
  period: FinancePeriodSummary;
  exceptions: FinanceExceptionsSummary;
  granularity: 'hour' | 'day' | 'month';
  series: FinanceSeriesBucket[];
  breakdown: {
    by_chain: FinanceBreakdownItem[];
    by_asset: FinanceBreakdownItem[];
    by_project: FinanceBreakdownItem[];
  };
  wallets: FinanceWalletTotal[];
};

export type FinanceLedgerItem = {
  order_id: string;
  merchant_order_id: string;
  project_id: string;
  project_name: string;
  chain: string;
  asset: string;
  receive_address: string;
  expected_amount: string;
  paid_amount: string;
  diff_amount: string;
  status: string;
  paid_at: string | null;
  tx_hash: string;
};

export type FinanceLedgerPage = {
  items: FinanceLedgerItem[];
  total: number;
  page: number;
  limit: number;
};

export type FinanceFilters = {
  preset: FinancePreset;
  from: string;
  to: string;
  tzMode: 'local' | 'utc';
  projectId: string;
  chain: string;
  asset: string;
  granularity: FinanceGranularity;
};

export function resolveLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildFinanceParams(
  filters: FinanceFilters,
  extra?: { page?: number; limit?: number }
): URLSearchParams {
  const sp = new URLSearchParams();
  sp.set('preset', filters.preset);
  if (filters.preset === 'custom') {
    if (filters.from) sp.set('from', filters.from);
    if (filters.to) sp.set('to', filters.to);
  }
  sp.set('tz', filters.tzMode === 'utc' ? 'UTC' : resolveLocalTimezone());
  if (filters.projectId) sp.set('project_id', filters.projectId);
  if (filters.chain) sp.set('chain', filters.chain);
  if (filters.asset) sp.set('asset', filters.asset);
  if (filters.granularity && filters.granularity !== 'auto') {
    sp.set('granularity', filters.granularity);
  }
  if (extra?.page !== undefined) sp.set('page', String(extra.page));
  if (extra?.limit !== undefined) sp.set('limit', String(extra.limit));
  return sp;
}

export function buildFinanceExportURL(filters: FinanceFilters): string {
  const qs = buildFinanceParams(filters).toString();
  return `/admin/api/finance/export.csv?${qs}`;
}

export function parseNum(raw?: string | number | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}

export function formatUSD(raw?: string | number | null): string {
  const n = parseNum(raw);
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCompactUSD(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${Math.round(n)}`;
}

export function truncateMiddle(val: string, head = 6, tail = 5): string {
  if (!val) return '-';
  if (val.length <= head + tail + 3) return val;
  return `${val.slice(0, head)}…${val.slice(-tail)}`;
}

export function formatPaidTime(iso?: string | null, lang: Lang = 'en'): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const ASSET_COLORS: Record<string, string> = {
  USDT: 'var(--fin-asset-usdt)',
  USDC: 'var(--fin-asset-usdc)',
  DAI: 'var(--fin-asset-dai)',
  FDUSD: 'var(--fin-asset-fdusd)',
};

const SERIES_PALETTE = [
  'var(--fin-series-1)',
  'var(--fin-series-2)',
  'var(--fin-series-3)',
  'var(--fin-series-4)',
  'var(--fin-series-5)',
  'var(--fin-series-6)',
  'var(--fin-series-7)',
  'var(--fin-series-8)',
];

export function getSeriesColor(key: string, idx: number): string {
  const lower = key.toLowerCase();
  if (CHAIN_COLORS[lower]) return CHAIN_COLORS[lower];
  const upper = key.toUpperCase();
  if (ASSET_COLORS[upper]) return ASSET_COLORS[upper];
  return SERIES_PALETTE[idx % SERIES_PALETTE.length];
}

export const FINANCE_I18N_DEFAULTS = {
  zh: {
    finPresetToday: '今日',
    finPresetYesterday: '昨日',
    finPreset7d: '近 7 天',
    finPreset30d: '近 30 天',
    finPresetMtd: '本月至今',
    finPresetLastMonth: '上月',
    finPresetCustom: '自定义',
    finFrom: '开始日期',
    finTo: '结束日期',
    finAllChains: '全部公链',
    finAllAssets: '全部币种',
    finTzLocal: '本地',
    finTzUtc: 'UTC',
    finTodayRevenue: '今日已确认收款',
    finPeriodRevenue: '区间收款总额',
    finPaymentPerf: '支付转化与客单',
    finExceptionsOrphans: '异常与孤儿入账',
    finVsYesterday: '较昨日同时段',
    finVsPrevPeriod: '较上周期',
    finOrdersCount: '{n} 笔订单',
    finSuccessRate: '支付成功率',
    finAov: '客单价',
    finPaidTotal: '成功 / 总创建',
    finUnderpaid: '少付',
    finOverpaid: '超付',
    finOrphans: '孤儿',
    finShortfall: '差额',
    finExcess: '溢价',
    finNoExceptions: '当前区间无异常与孤儿入账',
    finTrendTitle: '收款趋势',
    finTrendSub: '柱状图为已确认收款 (USD)，折线为成交笔数 · 粒度：{g} · 时区：{tz}',
    finModeTotal: '总计',
    finModeAsset: '按币种堆叠',
    finModeChain: '按公链堆叠',
    finGranHour: '小时',
    finGranDay: '按天',
    finGranMonth: '按月',
    finTrendEmptyTitle: '当前区间暂无已确认收款',
    finTrendEmptyDesc: '切换时间范围或清空筛选条件以查看历史收款趋势。',
    finBreakdownTitle: '收款构成',
    finBreakdownSub: '按公链、币种或商户项目统计已确认占比',
    finByChain: '按公链',
    finByAsset: '按币种',
    finByProject: '按项目',
    finBreakdownEmptyTitle: '暂无构成数据',
    finBreakdownEmptyDesc: '完成首笔链上确认收款后将自动统计分布占比。',
    finWalletsTitle: '收款钱包汇总',
    finWalletsSub: '统计各非托管观察钱包在当前区间的入账总额',
    finWalletsCount: '{n} 个钱包',
    finWalletsEmptyTitle: '暂无钱包入账汇总',
    finWalletsEmptyDesc: '当前筛选区间内尚无钱包收到已确认付款。',
    finThWalletAddr: '收款地址',
    finThPeriodVol: '区间收款',
    finThOrderCount: '成交笔数',
    finThLastPaid: '最近入账',
    finLedgerTitle: '收款明细账本',
    finLedgerSub: '点击任意订单行打开详情抽屉 · 差额非零行自动高亮',
    finLedgerEmptyTitle: '暂无明细记录',
    finLedgerEmptyDesc: '当前筛选条件下没有已结算（paid / overpaid）的订单明细。',
    finThExpectedPaid: '应付 / 实付',
    finThDiff: '差额',
    finThPaidAt: '入账时间',
    finCopied: '已复制',
    finCopy: '复制',
    finLoadFailed: '财务报表加载失败，请重试',
    finRetry: '重试',
    finTotalLabel: '合计',
  },
  en: {
    finPresetToday: 'Today',
    finPresetYesterday: 'Yesterday',
    finPreset7d: '7D',
    finPreset30d: '30D',
    finPresetMtd: 'MTD',
    finPresetLastMonth: 'Last Month',
    finPresetCustom: 'Custom',
    finFrom: 'From',
    finTo: 'To',
    finAllChains: 'All Chains',
    finAllAssets: 'All Assets',
    finTzLocal: 'Local',
    finTzUtc: 'UTC',
    finTodayRevenue: "Today's Revenue",
    finPeriodRevenue: 'Period Revenue',
    finPaymentPerf: 'Payment Performance',
    finExceptionsOrphans: 'Exceptions & Orphans',
    finVsYesterday: 'vs. same time yesterday',
    finVsPrevPeriod: 'vs. previous period',
    finOrdersCount: '{n} orders',
    finSuccessRate: 'Success rate',
    finAov: 'AOV',
    finPaidTotal: 'Paid / Created',
    finUnderpaid: 'Underpaid',
    finOverpaid: 'Overpaid',
    finOrphans: 'Orphans',
    finShortfall: 'Shortfall',
    finExcess: 'Excess',
    finNoExceptions: 'No exceptions or orphans in this period',
    finTrendTitle: 'Revenue Trend',
    finTrendSub: 'Bars: confirmed USD · Line: order count · Granularity: {g} · TZ: {tz}',
    finModeTotal: 'Total',
    finModeAsset: 'Stack by Asset',
    finModeChain: 'Stack by Chain',
    finGranHour: 'Hourly',
    finGranDay: 'Daily',
    finGranMonth: 'Monthly',
    finTrendEmptyTitle: 'No Confirmed Revenue in Period',
    finTrendEmptyDesc: 'Try expanding the date range or clearing filters to inspect historical trends.',
    finBreakdownTitle: 'Revenue Breakdown',
    finBreakdownSub: 'Confirmed volume share by chain, asset, or project',
    finByChain: 'By Chain',
    finByAsset: 'By Asset',
    finByProject: 'By Project',
    finBreakdownEmptyTitle: 'No Breakdown Data',
    finBreakdownEmptyDesc: 'Confirmed settlements will populate distribution metrics here.',
    finWalletsTitle: 'Receiving Wallet Totals',
    finWalletsSub: 'Period volume received per non-custodial watch-only address',
    finWalletsCount: '{n} wallets',
    finWalletsEmptyTitle: 'No Wallet Receipts',
    finWalletsEmptyDesc: 'No watch-only wallets received confirmed payments in this period.',
    finThWalletAddr: 'Receive Address',
    finThPeriodVol: 'Period Volume',
    finThOrderCount: 'Orders',
    finThLastPaid: 'Last Paid',
    finLedgerTitle: 'Settlement Ledger',
    finLedgerSub: 'Click any row to open Order Inspector · Non-zero diffs highlighted',
    finLedgerEmptyTitle: 'No Ledger Entries',
    finLedgerEmptyDesc: 'No settled (paid / overpaid) orders match the current filters.',
    finThExpectedPaid: 'Expected / Paid',
    finThDiff: 'Diff',
    finThPaidAt: 'Paid At',
    finCopied: 'Copied',
    finCopy: 'Copy',
    finLoadFailed: 'Failed to load finance report',
    finRetry: 'Retry',
    finTotalLabel: 'Total',
  },
} as const;

export type FinanceI18nKey = keyof (typeof FINANCE_I18N_DEFAULTS)['en'];

export function ft(t: AdminStrings, lang: Lang, key: FinanceI18nKey): string {
  const dict = t as Record<string, string>;
  return dict[key] ?? FINANCE_I18N_DEFAULTS[lang][key];
}
