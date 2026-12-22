// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/* What a file-backup job's page shows in place of VMs, retention and options:
 * the machines, their folders, the repository and the last backup of each. */
import { useTranslation } from "react-i18next";
import { CheckCircle2, Database, FolderOpen, Monitor } from "@/lib/icons";
import { DateTime } from "@/components/DateTime";
import { KpiCard } from "@/components/KpiCard";
import { Card } from "@/components/ui/card";
import { formatBytes } from "@/features/restore/files/lib";
import { cn } from "@/lib/utils";
import type { FileBackupSettings, FileBackupStored } from "@/types";

/** The newest backup any of the machines has. */
function newestBackup(settings: FileBackupSettings): FileBackupStored | null {
  return settings.agents.reduce<FileBackupStored | null>(
    (newest, { lastResult }) =>
      lastResult && (!newest || (lastResult.at ?? "") > (newest.at ?? "")) ? lastResult : newest,
    null,
  );
}

/** Its tiles: the machines, the folders, the repository and the last backup. */
export function FileBackupTiles({ settings }: { settings: FileBackupSettings }) {
  const { t } = useTranslation("jobs");
  const last = newestBackup(settings);
  const names = settings.agents.map((agent) => agent.name ?? agent.id).join(", ");
  const folders = settings.paths.join(", ");
  return (
    <>
      <KpiCard
        density="compact"
        icon={Monitor}
        tone={settings.agents.length ? "neutral" : "muted"}
        label={t("fileBackup.form.machines")}
        value={
          settings.agents.length === 1 ? (
            <span className="truncate text-base font-semibold" title={names}>
              {names}
            </span>
          ) : (
            <span className="nums" title={names || undefined}>
              {settings.agents.length}
            </span>
          )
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

/** What a job of one machine stored last. */
function LastBackup({ last }: { last: FileBackupStored }) {
  const { t } = useTranslation("jobs");
  return (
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
  );
}

/** Each machine of a job with the last backup stored of it. */
function MachineList({ settings }: { settings: FileBackupSettings }) {
  const { t } = useTranslation("jobs");
  return (
    <ul className="mt-3 divide-y divide-border border border-border text-sm" data-testid="job-machines">
      {settings.agents.map(({ id, name, lastResult: last }) => (
        <li key={id} className="flex items-center gap-2.5 px-3 py-2">
          <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{name ?? id}</span>
            <span className="block text-xs text-muted-foreground">
              {last
                ? [
                    last.type && t(`runType.${last.type}`),
                    t("fileBackup.details.files", { count: last.files }),
                    formatBytes(last.sizeBytes),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : t("fileBackup.details.never")}
              {last && last.skipped > 0 && (
                <span className="text-warning-text">
                  {" "}
                  · {t("fileBackup.details.skipped")}: {t("fileBackup.details.skippedValue", { count: last.skipped })}
                </span>
              )}
            </span>
          </span>
          {last?.at && (
            <span className="shrink-0 text-xs text-muted-foreground">
              <DateTime value={last.at} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** What the job backs up of its Windows machines, and the last backup the repository took of each. */
export function FileBackupResult({ settings, group = false }: { settings: FileBackupSettings; group?: boolean }) {
  const { t } = useTranslation("jobs");
  const { agents } = settings;
  const only = !group && agents.length === 1 ? agents[0] : null;
  return (
    <Card className={cn("flex flex-col p-5", !group && "h-full")} data-testid="file-backup-result">
      <h3 className="text-sm font-semibold">
        {t(only ? "fileBackup.details.resultTitle" : "fileBackup.form.machines")}
      </h3>
      {only ? (
        only.lastResult ? (
          <LastBackup last={only.lastResult} />
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{t("fileBackup.details.noResult")}</p>
        )
      ) : agents.length ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("machines.keep")}: <span className="nums">{settings.keep}</span>
          </p>
          <MachineList settings={settings} />
        </>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t("machines.noneYet")}</p>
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
