// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/* What a file-backup job's page shows in place of VMs, retention and options:
 * the machine, its folders, the repository and the last backup stored. */
import { useTranslation } from "react-i18next";
import { CheckCircle2, Database, FolderOpen, Monitor } from "@/lib/icons";
import { DateTime } from "@/components/DateTime";
import { KpiCard } from "@/components/KpiCard";
import { Card } from "@/components/ui/card";
import { formatBytes } from "@/features/restore/files/lib";
import type { FileBackupSettings } from "@/types";

/** Its tiles: the machine, the folders, the repository and the last backup. */
export function FileBackupTiles({ settings }: { settings: FileBackupSettings }) {
  const { t } = useTranslation("jobs");
  const last = settings.lastResult;
  const folders = settings.paths.join(", ");
  return (
    <>
      <KpiCard
        density="compact"
        icon={Monitor}
        tone={settings.agent.name ? "neutral" : "muted"}
        label={t("fileBackup.form.machine")}
        value={
          <span className="truncate text-base font-semibold" title={settings.agent.name ?? undefined}>
            {settings.agent.name ?? settings.agent.id ?? t("common:generic.na")}
          </span>
        }
        hint={t("fileBackup.details.keepHint", { count: settings.keep })}
      />
      <KpiCard
        density="compact"
        icon={FolderOpen}
        tone="neutral"
        label={t("fileBackup.form.paths")}
        value={<span className="nums">{settings.paths.length}</span>}
        hint={folders}
        hintTitle={folders}
      />
      <KpiCard
        density="compact"
        icon={Database}
        tone={settings.repository.name ? "neutral" : "muted"}
        label={t("fileBackup.form.repository")}
        value={
          <span className="truncate text-base font-semibold" title={settings.repository.name ?? undefined}>
            {settings.repository.name ?? settings.repository.id ?? t("common:generic.na")}
          </span>
        }
      />
      <KpiCard
        density="compact"
        icon={CheckCircle2}
        tone={last ? "success" : "muted"}
        label={t("fileBackup.details.lastBackup")}
        value={<span className="nums text-base font-semibold">{last ? formatBytes(last.bytes) : t("common:generic.na")}</span>}
        hint={last ? t("fileBackup.details.files", { count: last.files }) : t("fileBackup.details.never")}
      />
    </>
  );
}

/** The last backup the repository took, and what the job backs up. */
export function FileBackupResult({ settings }: { settings: FileBackupSettings }) {
  const { t } = useTranslation("jobs");
  const last = settings.lastResult;
  return (
    <Card className="flex h-full flex-col p-5" data-testid="file-backup-result">
      <h3 className="text-sm font-semibold">{t("fileBackup.details.resultTitle")}</h3>
      {last ? (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("fileBackup.details.when")}</dt>
          <dd>{last.at ? <DateTime value={last.at} /> : "—"}</dd>
          {last.type && (
            <>
              <dt className="text-muted-foreground">{t("fileBackup.details.type")}</dt>
              <dd>{t(`runType.${last.type}`)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t("fileBackup.details.content")}</dt>
          <dd>
            {t("fileBackup.details.files", { count: last.files })} · {formatBytes(last.bytes)}
          </dd>
          <dt className="text-muted-foreground">{t("fileBackup.details.stored")}</dt>
          <dd>{formatBytes(last.sizeBytes)}</dd>
          {last.skipped > 0 && (
            <>
              <dt className="text-muted-foreground">{t("fileBackup.details.skipped")}</dt>
              <dd className="text-warning-text">{t("fileBackup.details.skippedValue", { count: last.skipped })}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t("fileBackup.details.name")}</dt>
          <dd className="break-all font-mono text-xs">{last.name}</dd>
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t("fileBackup.details.noResult")}</p>
      )}
      <div className="mt-4 border-t border-border pt-3">
        <p className="text-xs font-medium text-muted-foreground">{t("fileBackup.form.paths")}</p>
        <ul className="mt-1 space-y-0.5 font-mono text-xs">
          {settings.paths.map((path) => (
            <li key={path}>{path}</li>
          ))}
        </ul>
        {settings.excludes.length > 0 && (
          <>
            <p className="mt-2 text-xs font-medium text-muted-foreground">{t("fileBackup.form.excludes")}</p>
            <ul className="mt-1 space-y-0.5 font-mono text-xs text-muted-foreground">
              {settings.excludes.map((pattern) => (
                <li key={pattern}>{pattern}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}
