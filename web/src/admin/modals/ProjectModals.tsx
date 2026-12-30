import React from 'react';
import { CollapsibleSection, Modal, formatDurationHuman } from '../../lib/ui';
import { IconAlert, IconCheck, IconCopy } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';

export function CreateProjectModal({
  t,
  projName,
  setProjName,
  webhookURL,
  setWebhookURL,
  easyPayEnabled,
  setEasyPayEnabled,
  busy = false,
  onClose,
  onSubmit,
}: {
  t: AdminStrings;
  projName: string;
  setProjName: (v: string) => void;
  webhookURL: string;
  setWebhookURL: (v: string) => void;
  easyPayEnabled: boolean;
  setEasyPayEnabled: (v: boolean) => void;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      title={t.ctaNewProject}
      onClose={onClose}
      onSubmit={busy ? undefined : onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={onSubmit} disabled={busy}>{t.confirm}</button>
        </>
      }
    >
      <div className="field">
        <label>{t.modalProjNameLabel}</label>
        <input className="input" value={projName} onChange={(e) => setProjName(e.target.value)} placeholder="My SaaS Store" />
      </div>
      <div className="field">
        <label>{t.modalProjWebhookLabel}</label>
        <input className="input" value={webhookURL} onChange={(e) => setWebhookURL(e.target.value)} placeholder="https://example.com/api/webhook" />
      </div>
      <label className="checkbox-row">
        <input type="checkbox" checked={easyPayEnabled} onChange={(e) => setEasyPayEnabled(e.target.checked)} />
        <span>{t.modalProjEasyPayLabel}</span>
      </label>
    </Modal>
  );
}

const ALL_WEBHOOK_EVENTS = [
  'order.detected',
  'order.paid',
  'order.overpaid',
  'order.underpaid',
  'order.late_paid',
  'order.expired',
  'order.cancelled',
] as const;

export function EditProjectModal({
  lang,
  t,
  editProjName,
  setEditProjName,
  editProjWebhook,
  setEditProjWebhook,
  editProjEvents,
  setEditProjEvents,
  editProjTTL,
  setEditProjTTL,
  editProjGrace,
  setEditProjGrace,
  busy = false,
  onClose,
  onSubmit,
}: {
  lang: Lang;
  t: AdminStrings;
  editProjName: string;
  setEditProjName: (v: string) => void;
  editProjWebhook: string;
  setEditProjWebhook: (v: string) => void;
  editProjEvents: string[];
  setEditProjEvents: (v: string[]) => void;
  editProjTTL: string;
  setEditProjTTL: (v: string) => void;
  editProjGrace: string;
  setEditProjGrace: (v: string) => void;
  busy?: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const toggleEvent = (ev: string) => {
    const active = editProjEvents.length === 0 ? [...ALL_WEBHOOK_EVENTS] : [...editProjEvents];
    const next = active.includes(ev) ? active.filter((x) => x !== ev) : [...active, ev];
    if (next.length === 0) return;
    setEditProjEvents(next.length === ALL_WEBHOOK_EVENTS.length ? [] : next);
  };
  return (
    <Modal
      title={t.editProjTitle}
      onClose={onClose}
      onSubmit={busy ? undefined : onSubmit}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t.cancel}</button>
          <button className="btn btn-primary" onClick={onSubmit} disabled={busy}>{t.save}</button>
        </>
      }
    >
      <div className="field">
        <label>{t.modalEditProjName}</label>
        <input className="input" value={editProjName} onChange={(e) => setEditProjName(e.target.value)} />
      </div>
      <div className="field">
        <label>{t.modalEditProjWebhook}</label>
        <input className="input" value={editProjWebhook} onChange={(e) => setEditProjWebhook(e.target.value)} placeholder="https://..." />
      </div>
      <CollapsibleSection
        title={t.modalEditProjAdv}
        summary={`${formatDurationHuman(editProjTTL, lang)} / ${formatDurationHuman(editProjGrace, lang)}`}
      >
        <div className="form-grid-2">
          <div className="field">
            <label>
              {t.orderTTL} <span className="mono text-primary">({formatDurationHuman(editProjTTL, lang)})</span>
            </label>
            <input className="input mono" type="number" value={editProjTTL} onChange={(e) => setEditProjTTL(e.target.value)} />
          </div>
          <div className="field">
            <label>
              {t.gracePeriod} <span className="mono text-primary">({formatDurationHuman(editProjGrace, lang)})</span>
            </label>
            <input className="input mono" type="number" value={editProjGrace} onChange={(e) => setEditProjGrace(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label>{lang === 'zh' ? '订阅 Webhook 事件（留空/全选表示接收全部事件）' : 'Subscribed Webhook Events (all selected = subscribe all)'}</label>
          <div className="inline-wrap-8">
            {ALL_WEBHOOK_EVENTS.map((ev) => {
              const checked = editProjEvents.length === 0 || editProjEvents.includes(ev);
              return (
                <label key={ev} className="checkbox-row">
                  <input type="checkbox" checked={checked} onChange={() => toggleEvent(ev)} />
                  <span className="mono text-xs">{ev}</span>
                </label>
              );
            })}
          </div>
        </div>
      </CollapsibleSection>
    </Modal>
  );
}

export function SecretsModal({
  t,
  createdSecrets,
  secretTab,
  setSecretTab,
  copiedKey,
  copyVal,
  onClose,
}: {
  t: AdminStrings;
  createdSecrets: any;
  secretTab: 'raw' | 'env' | 'easypay';
  setSecretTab: (tab: 'raw' | 'env' | 'easypay') => void;
  copiedKey: string;
  copyVal: (key: string, val: string) => void;
  onClose: () => void;
}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const envSnippet = [
    `USDHOOK_BASE_URL=${origin}`,
    createdSecrets.api_key ? `USDHOOK_API_KEY=${createdSecrets.api_key}` : '',
    createdSecrets.api_secret ? `USDHOOK_API_SECRET=${createdSecrets.api_secret}` : '',
    createdSecrets.webhook_secret ? `USDHOOK_WEBHOOK_SECRET=${createdSecrets.webhook_secret}` : '',
    createdSecrets.easypay_secret ? `USDHOOK_EASYPAY_SECRET=${createdSecrets.easypay_secret}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const easyPaySnippet = [
    `${t.modalEasyPayUrl}: ${origin}/easypay`,
    `${t.modalEasyPayPid}: ${createdSecrets.api_key || ''}`,
    `${t.modalEasyPayKey}: ${createdSecrets.easypay_secret || ''}`,
  ].join('\n');

  const rawItems = [
    { k: 'api_key', label: 'API Key / EasyPay PID', val: createdSecrets.api_key },
    { k: 'api_secret', label: 'API Secret (HMAC)', val: createdSecrets.api_secret },
    { k: 'webhook_secret', label: 'Webhook Secret', val: createdSecrets.webhook_secret },
    { k: 'easypay_secret', label: 'EasyPay Secret (MD5)', val: createdSecrets.easypay_secret },
  ].filter((x) => x.val);

  return (
    <Modal
      title={t.modalSecretsTitle}
      onClose={onClose}
      dismissible={false}
      footer={<button className="btn btn-primary" onClick={onClose}>{t.close}</button>}
    >
      <div className="callout callout-warn">
        <IconAlert size={15} />
        <span>{t.modalSecretsWarn}</span>
      </div>
      <div className={`segmented${createdSecrets.easypay_secret ? ' segmented-3' : ''}`}>
        <button type="button" className={secretTab === 'raw' ? 'active' : ''} onClick={() => setSecretTab('raw')}>
          {t.modalSecretsTabRaw}
        </button>
        <button type="button" className={secretTab === 'env' ? 'active' : ''} onClick={() => setSecretTab('env')}>
          .env
        </button>
        {createdSecrets.easypay_secret && (
          <button type="button" className={secretTab === 'easypay' ? 'active' : ''} onClick={() => setSecretTab('easypay')}>
            EasyPay
          </button>
        )}
      </div>
      {secretTab === 'raw' &&
        rawItems.map((item) => (
          <div className="copy-field" key={item.k}>
            <div className="min-w-0">
              <div className="copy-field-label">{item.label}</div>
              <div className="copy-field-val mono text-sm">{item.val}</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => copyVal(item.k, item.val)}>
              {copiedKey === item.k ? <IconCheck size={13} /> : <IconCopy size={13} />}
            </button>
          </div>
        ))}
      {secretTab === 'env' && (
        <div className="stack-8">
          <pre className="demo-webhook-pre text-sm">{envSnippet}</pre>
          <button className="btn btn-secondary btn-sm" onClick={() => copyVal('env-block', envSnippet)}>
            {copiedKey === 'env-block' ? <IconCheck size={13} /> : <IconCopy size={13} />}
            {copiedKey === 'env-block' ? t.modalSecretsCopiedEnv : t.modalSecretsCopyEnv}
          </button>
        </div>
      )}
      {secretTab === 'easypay' && createdSecrets.easypay_secret && (
        <div className="stack-8">
          <pre className="demo-webhook-pre text-sm">{easyPaySnippet}</pre>
          <button className="btn btn-secondary btn-sm" onClick={() => copyVal('ep-block', easyPaySnippet)}>
            {copiedKey === 'ep-block' ? <IconCheck size={13} /> : <IconCopy size={13} />}
            {copiedKey === 'ep-block' ? t.modalSecretsCopiedEasyPay : t.modalSecretsCopyEasyPay}
          </button>
        </div>
      )}
    </Modal>
  );
}
