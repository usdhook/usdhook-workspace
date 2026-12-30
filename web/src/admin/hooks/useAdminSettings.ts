import { Dispatch, SetStateAction, useState } from 'react';
import type { AdminStrings } from '../i18n';
import type { ApiMutateFn, ResourceKey } from './useAdminChains';

function parseOverridesText(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/[\n,]+/)) {
    const trimmed = line.trim();
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const code = trimmed.slice(0, idx).trim().toUpperCase();
      const val = trimmed.slice(idx + 1).trim();
      if (code && val) out[code] = val;
    }
  }
  return out;
}

interface Params {
  t: AdminStrings;
  setCsrf: Dispatch<SetStateAction<string>>;
  setTotpEnabled: Dispatch<SetStateAction<boolean>>;
  apiMutate: ApiMutateFn;
  refreshResources: (targets: ResourceKey[]) => Promise<void>;
  showToast: (kind: 'success' | 'error', text: string) => void;
}

export function useAdminSettings({
  t,
  setCsrf,
  setTotpEnabled,
  apiMutate,
  refreshResources,
  showToast,
}: Params) {
  const [rateMarkupBps, setRateMarkupBps] = useState('0');
  const [rateOverridesText, setRateOverridesText] = useState('');
  const [tgEnabled, setTgEnabled] = useState(false);
  const [tgBotToken, setTgBotToken] = useState('');
  const [tgChatID, setTgChatID] = useState('');
  const [tgLang, setTgLang] = useState<'en' | 'zh'>('en');
  const [hasTgToken, setHasTgToken] = useState(false);
  const [scannerIntervalSec, setScannerIntervalSec] = useState('4');
  const [scannerIdleIntervalSec, setScannerIdleIntervalSec] = useState('15');
  const [previewFiat, setPreviewFiat] = useState('CNY');
  const [previewAmount, setPreviewAmount] = useState('100');
  const [ratePreview, setRatePreview] = useState<{
    fiat_currency: string;
    fiat_amount: string;
    fiat_per_usd: string;
    estimated_usd: string;
  } | null>(null);
  const [tgTesting, setTgTesting] = useState(false);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [disableTotpPass, setDisableTotpPass] = useState('');
  const [disableTotpCode, setDisableTotpCode] = useState('');

  const hydrateSettings = (data: any) => {
    setRateMarkupBps(String(data.rate_markup_bps ?? 0));
    const ov = data.rate_fixed_overrides || {};
    setRateOverridesText(
      Object.entries(ov)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([ck, v]) => `${ck}=${v}`)
        .join('\n')
    );
    setTgEnabled(Boolean(data.telegram_enabled));
    setTgChatID(data.telegram_chat_id || '');
    setTgLang(data.telegram_lang === 'zh' ? 'zh' : 'en');
    setHasTgToken(Boolean(data.has_telegram_token));
    setScannerIntervalSec(String(data.scanner_interval_seconds ?? 4));
    setScannerIdleIntervalSec(String(data.scanner_idle_interval_seconds ?? 15));
  };

  const saveRateSettings = async () => {
    const bps = parseInt(rateMarkupBps, 10);
    if (Number.isNaN(bps) || bps < -5000 || bps > 5000) {
      return showToast('error', t.toastMarkupRange);
    }
    if (
      !(await apiMutate(
        '/admin/api/settings',
        'PATCH',
        { rate_markup_bps: bps, rate_fixed_overrides: parseOverridesText(rateOverridesText), overrides_set: true },
        'Failed to save rate settings'
      ))
    ) {
      return;
    }
    showToast('success', t.toastFxSaved);
    await refreshResources(['settings']);
  };

  const runRatePreview = async () => {
    const data = await apiMutate(
      '/admin/api/settings/rate-preview',
      'POST',
      { fiat_currency: previewFiat, fiat_amount: previewAmount },
      'Rate preview failed'
    );
    if (data) setRatePreview(data);
  };

  const saveTelegramSettings = async () => {
    const payload: any = { telegram_enabled: tgEnabled, telegram_chat_id: tgChatID, telegram_lang: tgLang };
    if (tgBotToken.trim() !== '') payload.telegram_bot_token = tgBotToken.trim();
    if (!(await apiMutate('/admin/api/settings', 'PATCH', payload, 'Failed to save Telegram settings'))) return;
    setTgBotToken('');
    showToast('success', t.toastTgSaved);
    await refreshResources(['settings']);
  };

  const sendTestTelegram = async () => {
    setTgTesting(true);
    try {
      const payload: any = { telegram_lang: tgLang };
      if (tgBotToken.trim() !== '') payload.telegram_bot_token = tgBotToken.trim();
      if (tgChatID.trim() !== '') payload.telegram_chat_id = tgChatID.trim();
      const data = await apiMutate('/admin/api/settings/test-telegram', 'POST', payload, 'Telegram test failed');
      if (!data) return;
      if (!data.ok) {
        showToast('error', data.error || 'Telegram test failed');
        return;
      }
      showToast('success', t.toastTgTestSent);
    } finally {
      setTgTesting(false);
    }
  };

  const saveScannerSettings = async () => {
    const active = parseInt(scannerIntervalSec, 10);
    const idle = parseInt(scannerIdleIntervalSec, 10);
    if (Number.isNaN(active) || active < 1 || active > 60) {
      return showToast('error', t.toastScanActiveRange);
    }
    if (Number.isNaN(idle) || idle < 1 || idle > 300) {
      return showToast('error', t.toastScanIdleRange);
    }
    const effectiveIdle = Math.max(idle, active);
    if (effectiveIdle !== idle) setScannerIdleIntervalSec(String(effectiveIdle));
    if (
      !(await apiMutate(
        '/admin/api/settings',
        'PATCH',
        { scanner_interval_seconds: active, scanner_idle_interval_seconds: effectiveIdle },
        'Failed to save scanner settings'
      ))
    ) {
      return;
    }
    showToast('success', t.toastScanSaved);
    await refreshResources(['settings']);
  };

  const changePassword = async () => {
    const data = await apiMutate(
      '/admin/api/security/password',
      'POST',
      { current_password: curPass, new_password: newPass },
      'Failed to update password'
    );
    if (!data) return;
    if (data.csrf_token) setCsrf(data.csrf_token);
    setCurPass('');
    setNewPass('');
    showToast('success', t.toastPasswordUpdated);
  };

  const startTOTPSetup = async () => {
    const data = await apiMutate('/admin/api/security/totp/setup', 'POST', undefined, 'Failed to setup TOTP');
    if (data) setTotpSetup(data);
  };

  const enableTOTP = async () => {
    if (!(await apiMutate('/admin/api/security/totp/enable', 'POST', { code: totpVerifyCode }, 'Invalid 2FA code'))) return;
    setTotpEnabled(true);
    setTotpSetup(null);
    setTotpVerifyCode('');
    showToast('success', t.toastTotpEnabled);
  };

  const disableTOTP = async () => {
    const data = await apiMutate(
      '/admin/api/security/totp/disable',
      'POST',
      { password: disableTotpPass, code: disableTotpCode.trim() },
      'Failed to disable 2FA'
    );
    if (!data) return;
    if (data.csrf_token) setCsrf(data.csrf_token);
    setTotpEnabled(false);
    setDisableTotpPass('');
    setDisableTotpCode('');
    showToast('success', t.toastTotpDisabled);
  };

  return {
    hydrateSettings,
    rateMarkupBps, setRateMarkupBps, rateOverridesText, setRateOverridesText, saveRateSettings,
    previewAmount, setPreviewAmount, previewFiat, setPreviewFiat, runRatePreview, ratePreview,
    tgEnabled, setTgEnabled, hasTgToken, tgBotToken, setTgBotToken, tgChatID, setTgChatID, tgLang, setTgLang, tgTesting,
    saveTelegramSettings, sendTestTelegram,
    scannerIntervalSec, setScannerIntervalSec, scannerIdleIntervalSec, setScannerIdleIntervalSec, saveScannerSettings,
    curPass, setCurPass, newPass, setNewPass, changePassword,
    totpSetup, totpVerifyCode, setTotpVerifyCode, disableTotpPass, setDisableTotpPass, disableTotpCode, setDisableTotpCode,
    startTOTPSetup, enableTOTP, disableTOTP,
  };
}
