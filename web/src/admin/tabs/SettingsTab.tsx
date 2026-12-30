import React from 'react';
import type { AdminStrings } from '../i18n';

type SettingsTabProps = {
  t: AdminStrings;
  demoMode: boolean;
  rateMarkupBps: string;
  setRateMarkupBps: (v: string) => void;
  rateOverridesText: string;
  setRateOverridesText: (v: string) => void;
  saveRateSettings: () => void;
  previewAmount: string;
  setPreviewAmount: (v: string) => void;
  previewFiat: string;
  setPreviewFiat: (v: string) => void;
  runRatePreview: () => void;
  ratePreview: any;
  tgEnabled: boolean;
  setTgEnabled: (v: boolean) => void;
  hasTgToken: boolean;
  tgBotToken: string;
  setTgBotToken: (v: string) => void;
  tgChatID: string;
  setTgChatID: (v: string) => void;
  tgLang: 'en' | 'zh';
  setTgLang: (v: 'en' | 'zh') => void;
  tgTesting: boolean;
  saveTelegramSettings: () => void;
  sendTestTelegram: () => void;
  scannerIntervalSec: string;
  setScannerIntervalSec: (v: string) => void;
  scannerIdleIntervalSec: string;
  setScannerIdleIntervalSec: (v: string) => void;
  saveScannerSettings: () => void;
};

export function SettingsTab({
  t,
  demoMode,
  rateMarkupBps,
  setRateMarkupBps,
  rateOverridesText,
  setRateOverridesText,
  saveRateSettings,
  previewAmount,
  setPreviewAmount,
  previewFiat,
  setPreviewFiat,
  runRatePreview,
  ratePreview,
  tgEnabled,
  setTgEnabled,
  hasTgToken,
  tgBotToken,
  setTgBotToken,
  tgChatID,
  setTgChatID,
  tgLang,
  setTgLang,
  tgTesting,
  saveTelegramSettings,
  sendTestTelegram,
  scannerIntervalSec,
  setScannerIntervalSec,
  scannerIdleIntervalSec,
  setScannerIdleIntervalSec,
  saveScannerSettings,
}: SettingsTabProps) {
  const bps = parseInt(rateMarkupBps || '0', 10) || 0;
  const sample = (100 * (1 + bps / 10000)).toFixed(2);
  const idleDisplay = Math.max(parseInt(scannerIdleIntervalSec || '15', 10) || 15, parseInt(scannerIntervalSec || '4', 10) || 4);

  return (
    <div className="settings-grid">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">{t.settingsFxTitle}</h3>
            <div className="panel-subtitle">{t.settingsFxSub}</div>
          </div>
        </div>
        <div className="panel-body-stack">
          <div className="field">
            <label>{t.settingsFxMarkupLabel}</label>
            <div className="inline-wrap-10">
              <input
                className="input mono input-w-160"
                type="number"
                value={rateMarkupBps}
                onChange={(e) => setRateMarkupBps(e.target.value)}
              />
              <span className="badge badge-neutral mono">
                {`${bps >= 0 ? '+' : ''}${(bps / 100).toFixed(2)}%`}
              </span>
              <span className="mono text-sm text-muted">
                {t.settingsFxSample.replace('{val}', sample)}
              </span>
            </div>
          </div>
          <div className="field">
            <label>{t.settingsFxOverridesLabel}</label>
            <textarea
              className="input mono compact-field input-textarea"
              rows={3}
              value={rateOverridesText}
              onChange={(e) => setRateOverridesText(e.target.value)}
              placeholder={'CNY=7.30\nEUR=0.92'}
            />
          </div>
          <div>
            <button className="btn btn-primary" disabled={demoMode} onClick={saveRateSettings}>
              {t.settingsFxSave}
            </button>
          </div>

          <div className="settings-divider-block">
            <div className="settings-sub-heading">{t.settingsFxPreviewTitle}</div>
            <div className="inline-wrap-8">
              <input
                className="input mono input-w-110"
                value={previewAmount}
                onChange={(e) => setPreviewAmount(e.target.value)}
                placeholder="100"
              />
              <select
                className="select input-w-100"
                value={previewFiat}
                onChange={(e) => setPreviewFiat(e.target.value)}
              >
                <option value="CNY">CNY</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="HKD">HKD</option>
                <option value="JPY">JPY</option>
              </select>
              <button className="btn btn-secondary btn-sm" onClick={runRatePreview}>
                {t.settingsFxPreviewBtn}
              </button>
            </div>
            {ratePreview && (
              <div className="callout callout-success mono text-sm">
                <span>
                  {ratePreview.fiat_amount} {ratePreview.fiat_currency} ≈ <strong>{ratePreview.estimated_usd} USDT/USDC</strong> (1 USD ≈ {ratePreview.fiat_per_usd} {ratePreview.fiat_currency})
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">{t.settingsTgTitle}</h3>
            <div className="panel-subtitle">{t.settingsTgSub}</div>
          </div>
          <span className={tgEnabled && hasTgToken ? 'badge badge-success' : 'badge badge-neutral'}>
            {tgEnabled && hasTgToken ? t.enabled : t.disabled}
          </span>
        </div>
        <div className="panel-body-stack">
          <label className="checkbox-row">
            <input type="checkbox" checked={tgEnabled} onChange={(e) => setTgEnabled(e.target.checked)} />
            <span>{t.settingsTgEnable}</span>
          </label>
          <div className="field">
            <label>
              Bot Token {hasTgToken ? t.settingsTgTokenSaved : t.settingsTgTokenHint}
            </label>
            <input
              className="input mono"
              type="password"
              value={tgBotToken}
              onChange={(e) => setTgBotToken(e.target.value)}
              placeholder="123456:ABC-DEF..."
            />
          </div>
          <div className="field">
            <label>Chat ID</label>
            <input
              className="input mono"
              value={tgChatID}
              onChange={(e) => setTgChatID(e.target.value)}
              placeholder="-1001234567890"
            />
          </div>
          <div className="field">
            <label>{t.settingsTgLangLabel}</label>
            <select
              className="select input-w-200"
              value={tgLang}
              onChange={(e) => setTgLang(e.target.value === 'zh' ? 'zh' : 'en')}
            >
              <option value="en">{t.settingsTgLangEn}</option>
              <option value="zh">{t.settingsTgLangZh}</option>
            </select>
          </div>
          <div className="inline-wrap-8">
            <button className="btn btn-primary" disabled={demoMode} onClick={saveTelegramSettings}>
              {t.settingsTgSave}
            </button>
            <button className="btn btn-secondary" disabled={demoMode || tgTesting} onClick={sendTestTelegram}>
              {tgTesting ? t.settingsTgTesting : t.settingsTgTest}
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">{t.settingsScanTitle}</h3>
            <div className="panel-subtitle">{t.settingsScanSub}</div>
          </div>
          <span className="badge badge-neutral mono">
            {scannerIntervalSec || '4'}s / {idleDisplay}s
          </span>
        </div>
        <div className="panel-body-stack">
          <div className="field">
            <label>{t.settingsScanActiveLabel}</label>
            <input
              className="input mono input-w-160"
              type="number"
              min={1}
              max={60}
              value={scannerIntervalSec}
              onChange={(e) => setScannerIntervalSec(e.target.value)}
            />
          </div>
          <div className="field">
            <label>{t.settingsScanIdleLabel}</label>
            <input
              className="input mono input-w-160"
              type="number"
              min={1}
              max={300}
              value={scannerIdleIntervalSec}
              onChange={(e) => setScannerIdleIntervalSec(e.target.value)}
            />
          </div>
          <div className="settings-hint">{t.settingsScanTip}</div>
          <div>
            <button className="btn btn-primary" disabled={demoMode} onClick={saveScannerSettings}>
              {t.settingsScanSave}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
