// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/**
 * Restore → Windows Client / Server: the machines backed up through the agent,
 * and the stored backups of the one picked. A backup opens in the file
 * browser, as a VM's restore point does, where its files are downloaded or
 * written back to a machine (abr-core doc/WindowsAgent.md).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FolderOpen, Loader2, Monitor, Plus } from "@/lib/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateTime } from "@/components/DateTime";
import { EmptyState } from "@/components/EmptyState";
import { toast } from "@/components/ui/sonner";
import { backupKindLabel } from "@/lib/run-type";
import { cn } from "@/lib/utils";
import { useCan } from "@/store/permissions";
import { useWorldStore } from "@/store/world";
import { useAgents } from "@/features/inventory/components/WindowsAgents";
import type { AgentBackupPoint, WindowsAgent } from "@/types";
import { fileSessionPath, flrRefusal, formatBytes, useFlr } from "../files/lib";
import { FILE_SESSIONS_KEY } from "../files/OpenFileSessions";

export function AgentRestoreStep({ onSessionLimit }: { onSessionLimit: (message: string | null) => void }) {
  const { t } = useTranslation("restore");
  const { data: agents = [], isLoading, error } = useAgents();
  const [agentId, setAgentId] = useState<string | null>(null);
  const agent = agents.find((a) => a.id === agentId) ?? null;

  // The first machine is picked, so the backups show at once.
  useEffect(() => {
    if (!agentId && agents.length > 0) setAgentId(agents[0].id);
  }, [agentId, agents]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <Card className="h-max">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("agent.machines")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("agent.machinesDesc")}</p>
        </CardHeader>
        <CardContent className="pt-0">
          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t("agent.loading")}
            </p>
          ) : error ? (
            <p className="text-sm text-danger-text">{String((error as Error).message)}</p>
          ) : agents.length === 0 ? (
            <EmptyState
              icon={Monitor}
              title={t("agent.noMachines")}
              description={t("agent.noMachinesDesc")}
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/inventory">{t("agent.toInventory")}</Link>
                </Button>
              }
              compact
            />
          ) : (
            <ul className="space-y-1.5" data-testid="agent-restore-machines">
              {agents.map((a) => (
                <MachineRow key={a.id} agent={a} selected={a.id === agentId} onSelect={() => setAgentId(a.id)} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {agent && <BackupList agent={agent} onSessionLimit={onSessionLimit} />}
    </div>
  );
}

function MachineRow({ agent, selected, onSelect }: { agent: WindowsAgent; selected: boolean; onSelect: () => void }) {
  const { t } = useTranslation("restore");
  const online = agent.status === "online";
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          "group flex w-full items-center gap-3 border px-3 py-2.5 text-left transition-colors duration-250",
          selected ? "border-primary bg-primary/[0.06]" : "border-border bg-card hover:border-primary/60",
        )}
      >
        <span className="relative flex h-7 w-7 shrink-0 items-center justify-center bg-muted/60 text-muted-foreground">
          <Monitor className="h-3.5 w-3.5" />
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-card",
              online ? "bg-success" : "bg-muted-foreground/50",
            )}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{agent.hostname}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {agent.osName || t("agent.windows")} · {online ? t("agent.online") : t("agent.offline")}
          </span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/50 group-hover:text-primary" />
      </button>
    </li>
  );
}

function BackupList({ agent, onSessionLimit }: { agent: WindowsAgent; onSessionLimit: (message: string | null) => void }) {
  const { t } = useTranslation("restore");
  const navigate = useNavigate();
  const flr = useFlr();
  const queryClient = useQueryClient();
  const listAgentBackups = useWorldStore((s) => s.listAgentBackups);
  const mode = useWorldStore((s) => s.mode);
  const mayBrowse = useCan("restore.files_browse");
  const mayCreateJob = useCan("job.create");
  const [opening, setOpening] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["agent-backups", agent.id, mode],
    queryFn: async () => {
      const outcome = await listAgentBackups(agent.id);
      if (!outcome.ok) throw new Error(outcome.message);
      return outcome.value;
    },
  });
  const points = data ?? [];

  const open = async (point: AgentBackupPoint) => {
    setOpening(point.id);
    try {
      const session = await flr.open({ restorePointId: point.id });
      void queryClient.invalidateQueries({ queryKey: FILE_SESSIONS_KEY });
      navigate(fileSessionPath(session.id));
    } catch (err) {
      const refusal = flrRefusal(err);
      if (refusal.code === "flr_session_limit") {
        onSessionLimit(refusal.message);
        return;
      }
      toast.error(t("flr.open.failed"), { description: refusal.message ?? undefined });
    } finally {
      setOpening(null);
    }
  };

  return (
    <Card className="h-max">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t("agent.backupsOf", { name: agent.hostname })}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("agent.backupsDesc")}</p>
      </CardHeader>
      <CardContent className="pt-0">
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t("agent.loadingBackups")}
          </p>
        ) : error ? (
          <p className="text-sm text-danger-text">{String((error as Error).message)}</p>
        ) : points.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={t("agent.noBackups")}
            description={t("agent.noBackupsDesc")}
            action={
              mayCreateJob ? (
                <Button asChild variant="outline" size="sm">
                  <Link to={`/jobs/new/file-backup?agent=${encodeURIComponent(agent.id)}`}>
                    <Plus className="h-3.5 w-3.5" />
                    {t("agent.createJob")}
                  </Link>
                </Button>
              ) : undefined
            }
            compact
          />
        ) : (
          <ul className="space-y-1.5" data-testid="agent-restore-backups">
            {points.map((point, index) => (
              <li
                key={point.id}
                className="flex flex-wrap items-center gap-3 border border-border bg-card px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {point.createdAt ? <DateTime value={point.createdAt} /> : t("agent.unknownTime")}
                    <Badge variant={point.type === "full" ? "info" : "outline"}>
                      {backupKindLabel({
                        type: point.type === "full" ? "full" : "incremental",
                        differential: point.type === "differential",
                      })}
                    </Badge>
                    {index === 0 && (
                      <span className="text-xs font-normal text-muted-foreground">{t("agent.newest")}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {[
                      point.jobName,
                      point.repositoryName,
                      point.sizeBytes != null ? formatBytes(point.sizeBytes) : null,
                      point.paths.join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {!point.restorable && (
                    <span className="mt-0.5 block text-xs text-warning-text">{t("agent.chainBroken")}</span>
                  )}
                </span>
                <Button
                  size="sm"
                  variant={index === 0 ? "default" : "outline"}
                  onClick={() => void open(point)}
                  disabled={!mayBrowse || !point.restorable || opening !== null}
                  title={!mayBrowse ? t("agent.notAllowed") : !point.restorable ? t("agent.chainBroken") : undefined}
                >
                  {opening === point.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderOpen className="h-3.5 w-3.5" />
                  )}
                  {t("agent.browse")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
