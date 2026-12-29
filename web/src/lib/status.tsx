import React from 'react';

export type UILang = 'zh' | 'en';

export async function safeFetchJSON(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(url, { credentials: 'same-origin', ...init });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }
  return { ok: res.ok, status: res.status, data };
}

/** Human-readable duration helper (e.g., 1800 -> "30 分钟" / "30 min"). */
export function formatDurationHuman(seconds: number | string, lang: UILang): string {
  const n = typeof seconds === 'string' ? parseInt(seconds, 10) : seconds;
  if (Number.isNaN(n) || n < 0) return '';
  if (n === 0) return lang === 'zh' ? '关闭' : 'Off';
  if (n < 60) return lang === 'zh' ? `${n} 秒` : `${n}s`;
  const mins = Math.floor(n / 60);
  const remS = n % 60;
  if (mins < 60) {
    if (remS === 0) return lang === 'zh' ? `${mins} 分钟` : `${mins} min`;
    return lang === 'zh' ? `${mins} 分 ${remS} 秒` : `${mins}m ${remS}s`;
  }
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (remM === 0) return lang === 'zh' ? `${hrs} 小时` : `${hrs}h`;
  return lang === 'zh' ? `${hrs} 小时 ${remM} 分` : `${hrs}h ${remM}m`;
}

type StatusMeta = {
  cls: string;
  zh: string;
  en: string;
  hintZh: string;
  hintEn: string;
};

const STATUS_DICT: Record<string, StatusMeta> = {
  created: {
    cls: 'badge-neutral',
    zh: '待选链',
    en: 'Created',
    hintZh: '订单已创建，等待买家在收银台选择付款网络',
    hintEn: 'Order created, waiting for payer to pick a network',
  },
  pending: {
    cls: 'badge-primary',
    zh: '待支付',
    en: 'Pending',
    hintZh: '已分配收款地址与精确金额，正在监听链上入账',
    hintEn: 'Deposit address assigned; listening for on-chain transfer',
  },
  detected: {
    cls: 'badge-primary',
    zh: '已检测到',
    en: 'Detected',
    hintZh: '链上已发现匹配转账，等待区块确认',
    hintEn: 'Matching on-chain transfer detected; awaiting confirmations',
  },
  confirming: {
    cls: 'badge-primary',
    zh: '确认中',
    en: 'Confirming',
    hintZh: '区块确认中，达到安全确认数后自动完结防回滚',
    hintEn: 'Confirming blocks for reorg protection before finalization',
  },
  paid: {
    cls: 'badge-success',
    zh: '已支付',
    en: 'Paid',
    hintZh: '资金已安全确认并直达商户钱包',
    hintEn: 'Confirmed on-chain and settled directly to merchant wallet',
  },
  overpaid: {
    cls: 'badge-success',
    zh: '超额支付',
    en: 'Overpaid',
    hintZh: '实付金额高于应付金额，订单已自动放行',
    hintEn: 'Paid amount exceeded expected amount; order finalized',
  },
  underpaid: {
    cls: 'badge-warn',
    zh: '少付待核',
    en: 'Underpaid',
    hintZh: '实付低于应付金额，请在孤儿补单中人工核销或联系买家补足',
    hintEn: 'Paid less than expected; reconcile manually in Orphans or request remainder',
  },
  expired: {
    cls: 'badge-danger',
    zh: '已超时',
    en: 'Expired',
    hintZh: '订单已超过有效期关闭（宽限期内入账仍会被记录）',
    hintEn: 'Order expired past TTL (late transfers inside grace period are still captured)',
  },
  cancelled: {
    cls: 'badge-danger',
    zh: '已取消',
    en: 'Cancelled',
    hintZh: '订单已主动取消，不再接受新入账',
    hintEn: 'Order cancelled and closed',
  },
  delivered: {
    cls: 'badge-success',
    zh: '已送达',
    en: 'Delivered',
    hintZh: '商户回调接口已返回 2xx 成功响应',
    hintEn: 'Merchant webhook endpoint acknowledged with 2xx',
  },
  delivering: {
    cls: 'badge-primary',
    zh: '投递中',
    en: 'Delivering',
    hintZh: '正在向商户发送回调请求',
    hintEn: 'Delivering webhook payload to merchant endpoint',
  },
  failed: {
    cls: 'badge-danger',
    zh: '投递失败',
    en: 'Failed',
    hintZh: '回调失败，系统按指数退避重试，也可手动重发',
    hintEn: 'Delivery failed; retrying with exponential backoff or resend manually',
  },
  healthy: {
    cls: 'badge-success',
    zh: '正常',
    en: 'Healthy',
    hintZh: '扫块节点运行正常，延迟在健康范围内',
    hintEn: 'Scanner healthy and synced with chain head',
  },
  degraded: {
    cls: 'badge-danger',
    zh: '异常/延迟',
    en: 'Degraded',
    hintZh: 'RPC 节点报错或区块延迟偏高，点击检查配置',
    hintEn: 'RPC error or high block lag; click to inspect chain config',
  },
};

export function getStatusMeta(status: string, lang: UILang = 'zh'): { cls: string; label: string; hint: string } {
  const key = (status || '').toLowerCase();
  const meta = STATUS_DICT[key];
  if (!meta) {
    return { cls: 'badge-neutral', label: status || '-', hint: status || '' };
  }
  return {
    cls: meta.cls,
    label: lang === 'zh' ? meta.zh : meta.en,
    hint: lang === 'zh' ? meta.hintZh : meta.hintEn,
  };
}

export function StatusBadge({
  status,
  lang = 'zh',
  suffix,
}: {
  status: string;
  lang?: UILang;
  suffix?: string;
}) {
  const m = getStatusMeta(status, lang);
  return (
    <span className={`badge ${m.cls}`} title={m.hint}>
      {m.label}
      {suffix ? ` ${suffix}` : ''}
    </span>
  );
}
