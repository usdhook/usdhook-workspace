import React from 'react';
import { EmptyState, RowActionMenu, formatDurationHuman } from '../../lib/ui';
import { IconCheck, IconCopy, IconFolder } from '../../icons';
import type { AdminStrings } from '../i18n';
import type { Lang } from '../types';

type ProjectsTabProps = {
  lang: Lang;
  t: AdminStrings;
  demoMode: boolean;
  projects: any[];
  copiedKey: string;
  pendingIds: Set<string>;
  copyVal: (key: string, val: string) => void;
  openEditProject: (p: any) => void;
  toggleProjectEasyPay: (p: any) => void;
  rotateProjectSecrets: (p: any) => void;
  onNewProject: () => void;
};

export function ProjectsTab({
  lang,
  t,
  demoMode,
  projects,
  copiedKey,
  pendingIds,
  copyVal,
  openEditProject,
  toggleProjectEasyPay,
  rotateProjectSecrets,
  onNewProject,
}: ProjectsTabProps) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{t.titleProjects}</h3>
          <div className="panel-subtitle">{t.projectsSub}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t.thName}</th>
              <th>{t.thApiKey}</th>
              <th>{t.thWebhookUrl}</th>
              <th>{t.thTtlGrace}</th>
              <th>{t.thEasyPay}</th>
              <th>{t.thActions}</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.ID}>
                <td className="font-semibold">{p.Name}</td>
                <td>
                  <div className="inline-flex-gap-6">
                    <span className="mono text-sm">{p.APIKey}</span>
                    <button className="btn btn-ghost btn-sm btn-icon-compact" onClick={() => copyVal(p.ID, p.APIKey)}>
                      {copiedKey === p.ID ? <IconCheck size={13} /> : <IconCopy size={13} />}
                    </button>
                  </div>
                </td>
                <td className="mono cell-truncate-220 text-secondary">
                  {p.WebhookURL || '-'}
                </td>
                <td className="text-sm" title={`${p.OrderTTLSeconds || 1800}s / ${p.GracePeriodSeconds ?? 1800}s`}>
                  <span className="mono">{formatDurationHuman(p.OrderTTLSeconds || 1800, lang)}</span>
                  <span className="text-muted"> / {formatDurationHuman(p.GracePeriodSeconds ?? 1800, lang)}</span>
                </td>
                <td>
                  <span className={p.EasyPayEnabled ? 'badge badge-success' : 'badge badge-neutral'}>
                    {p.EasyPayEnabled ? t.enabled : t.disabled}
                  </span>
                </td>
                <td>
                  <div className="row-actions">
                    <button className="btn btn-secondary btn-sm" disabled={demoMode} onClick={() => openEditProject(p)}>
                      {t.edit}
                    </button>
                    <RowActionMenu
                      ariaLabel={t.moreActions}
                      items={[
                        {
                          id: 'easypay',
                          label: p.EasyPayEnabled ? t.easyPayDisable : t.easyPayEnable,
                          disabled: demoMode || pendingIds.has(`ep-${p.ID}`),
                          onClick: () => toggleProjectEasyPay(p),
                        },
                        {
                          id: 'rotate',
                          label: t.rotateSecrets,
                          danger: true,
                          disabled: demoMode,
                          onClick: () => rotateProjectSecrets(p),
                        },
                      ]}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {projects.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    icon={<IconFolder size={20} />}
                    title={t.projectsEmptyTitle}
                    description={t.projectsEmptyDesc}
                    action={!demoMode ? { label: t.ctaNewProject, onClick: onNewProject } : undefined}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
