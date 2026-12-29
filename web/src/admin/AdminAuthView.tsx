import React from 'react';
import { IconAlert, IconLogo, IconMoon, IconShield, IconSun } from '../icons';
import type { AdminStrings } from './i18n';
import type { Lang } from './types';

type AdminAuthViewProps = {
  needSetup: boolean;
  demoMode: boolean;
  lang: Lang;
  theme: 'light' | 'dark';
  t: AdminStrings;
  username: string;
  setUsername: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  totpRequired: boolean;
  totpCode: string;
  setTotpCode: (v: string) => void;
  authErr: string;
  busy?: boolean;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSubmit: (endpoint: '/admin/api/login' | '/admin/api/setup') => void;
  onDemoLogin: () => void;
};

export function AdminAuthView({
  needSetup,
  demoMode,
  lang,
  theme,
  t,
  username,
  setUsername,
  password,
  setPassword,
  totpRequired,
  totpCode,
  setTotpCode,
  authErr,
  busy = false,
  onToggleLang,
  onToggleTheme,
  onSubmit,
  onDemoLogin,
}: AdminAuthViewProps) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-brand">
            <IconLogo size={26} />
            <span className="auth-brand-name">USDHook</span>
          </div>
          <div className="flex-gap-6">
            <button className="btn btn-ghost btn-sm" onClick={onToggleLang}>
              {lang === 'zh' ? 'EN' : '中文'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={onToggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
            </button>
          </div>
        </div>

        <h2 className="auth-title">{needSetup ? t.setupTitle : t.loginTitle}</h2>
        <p className="auth-desc">{needSetup ? t.setupDesc : t.loginDesc}</p>

        <div className="stack-14">
          <div className="field">
            <label>{t.username}</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin" />
          </div>
          <div className="field">
            <label>{t.password}</label>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !busy && onSubmit(needSetup ? '/admin/api/setup' : '/admin/api/login')}
              placeholder={needSetup ? t.passSetupPlaceholder : t.passLoginPlaceholder}
            />
          </div>

          {!needSetup && totpRequired && (
            <div className="field">
              <label>{t.totpCode}</label>
              <input
                className="input mono"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !busy && onSubmit('/admin/api/login')}
                placeholder={t.totpPlaceholder}
                autoFocus
              />
            </div>
          )}

          {authErr && (
            <div className="callout callout-danger">
              <IconAlert size={15} />
              <span>{authErr}</span>
            </div>
          )}

          <button
            className="btn btn-primary btn-lg btn-full auth-submit-btn"
            disabled={busy}
            onClick={() => onSubmit(needSetup ? '/admin/api/setup' : '/admin/api/login')}
          >
            {busy ? '...' : needSetup ? t.setupBtn : t.loginBtn}
          </button>

          {demoMode && (
            <button className="btn btn-ghost btn-lg btn-full auth-demo-btn" disabled={busy} onClick={onDemoLogin}>
              {t.demoLoginBtn}
            </button>
          )}
        </div>

        <div className="auth-footer">
          <IconShield size={13} />
          <span>{t.authFooterTrust}</span>
        </div>
      </div>
    </div>
  );
}
