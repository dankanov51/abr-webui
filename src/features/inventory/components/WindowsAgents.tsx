// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/**
 * The inventory source "Windows Client / Server": Windows machines backed up
 * through the AltaStor agent (abr-core doc/WindowsAgent.md).
 *
 * The card lists the machines whose agents signed up. A click on its title
 * opens the download: the appliance makes a registration token and hands out
 * abr-agent.msi with itself, its certificate fingerprint and that token
 * written in, so a double click on the Windows machine installs the agent and
 * signs it up. The plain MSI and its msiexec line are there for a software
 * deployment.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Check, Copy, DatabaseBackup, Download, Loader2, Monitor, Trash2 } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Hint } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/sonner";
import { downloadBlob } from "@/lib/download";
import { qk } from "@/lib/query";
import { cn } from "@/lib/utils";
import { useCan } from "@/store/permissions";
import { useWorldStore } from "@/store/world";
import type { AgentRegistrationToken, WindowsAgent } from "@/types";

/** Agents report every 30 s; the list follows a little behind. */
const REFRESH_MS = 30_000;

export function useAgents() {
  const listAgents = useWorldStore((s) => s.listAgents);
  const mode = useWorldStore((s) => s.mode);
  const allowed = useCan("inventory.view");
  return useQuery({
    queryKey: [...qk.agents, mode],
    queryFn: async () => {
      const outcome = await listAgents();
      if (!outcome.ok) throw new Error(outcome.message);
      return outcome.value;
    },
    enabled: allowed,
    refetchInterval: REFRESH_MS,
  });
}

/** The Inventory page's card for Windows clients and servers. */
export function WindowsAgentsCard() {
  const { t } = useTranslation("inventory");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [removing, setRemoving] = useState<WindowsAgent | null>(null);
  const { data: agents = [], isLoading, error } = useAgents();
  const canDelete = useCan("inventory.delete");
  const online = agents.filter((a) => a.status === "online").length;

  return (
    <Card className="h-max">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          onClick={() => setDownloadOpen(true)}
          className="flex min-w-0 items-center gap-2 px-1.5 py-1 text-left text-sm font-semibold text-foreground hover:text-primary"
          aria-haspopup="dialog"
        >
          <Monitor className="h-4 w-4 shrink-0" />
          <span className="truncate">{t("windowsAgents.title")}</span>
          {agents.length > 0 && (
            <Hint label={t("windowsAgents.onlineOf", { online, total: agents.length })}>
              <span className="nums text-xs font-normal text-muted-foreground">
                {online}/{agents.length}
              </span>
            </Hint>
          )}
        </button>
        <Hint label={t("windowsAgents.downloadHint")}>
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            aria-label={t("windowsAgents.download")}
            onClick={() => setDownloadOpen(true)}
          >
            <Download className="h-4 w-4" />
          </Button>
        </Hint>
      </div>

      <div className="p-2">
        {isLoading ? (
          <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t("windowsAgents.loading")}
          </p>
        ) : error ? (
          <p className="px-2 py-1.5 text-sm text-danger-text">{String((error as Error).message)}</p>
        ) : agents.length === 0 ? (
          <div className="space-y-2 px-2 py-1.5">
            <p className="text-sm text-muted-foreground">{t("windowsAgents.empty")}</p>
            <Button variant="subtle" size="sm" onClick={() => setDownloadOpen(true)}>
              <Download className="h-3.5 w-3.5" />
              {t("windowsAgents.download")}
            </Button>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {agents.map((agent) => (
              <AgentRow
                key={agent.id}
                agent={agent}
                onRemove={canDelete ? () => setRemoving(agent) : undefined}
              />
            ))}
          </ul>
        )}
      </div>

      <AgentDownloadDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
      <RemoveAgentDialog agent={removing} onClose={() => setRemoving(null)} />
    </Card>
  );
}

function formatMoment(iso: string, language: string): string {
  const moment = new Date(iso);
  return Number.isNaN(moment.getTime())
    ? iso
    : moment.toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });
}

function AgentRow({ agent, onRemove }: { agent: WindowsAgent; onRemove?: () => void }) {
  const { t, i18n } = useTranslation("inventory");
  const navigate = useNavigate();
  const canCreateJob = useCan("job.create");
  const isOnline = agent.status === "online";
  const volumes = agent.volumes.map((v) => v.mountPoint.replace(/\\$/, "")).join(" ");
  const details = [
    agent.osName,
    agent.domain,
    volumes && t("windowsAgents.volumes", { volumes }),
    agent.agentVersion && t("windowsAgents.version", { version: agent.agentVersion }),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="group/agent flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-muted/60">
      <Hint label={isOnline ? t("windowsAgents.online") : t("windowsAgents.offline")}>
        <span
          className={cn("h-2 w-2 shrink-0 rounded-full", isOnline ? "bg-success" : "bg-muted-foreground/50")}
          aria-label={isOnline ? t("windowsAgents.online") : t("windowsAgents.offline")}
          role="img"
        />
      </Hint>
      <div className="min-w-0 flex-1">
        <Hint label={details}>
          <p className="truncate text-sm text-foreground">{agent.hostname}</p>
        </Hint>
        <p className="truncate text-xs text-muted-foreground">
          {agent.osKind === "server" ? t("windowsAgents.server") : agent.osKind === "client" ? t("windowsAgents.client") : agent.osName}
          {!isOnline && agent.lastSeenAt && (
            <>
              {" · "}
              {t("windowsAgents.lastSeen")} {formatMoment(agent.lastSeenAt, i18n.language)}
            </>
          )}
        </p>
        {!agent.followsCertificate && (
          <Hint label={t("windowsAgents.updateHint")}>
            <p className="truncate text-xs text-warning-text">{t("windowsAgents.updateNeeded")}</p>
          </Hint>
        )}
      </div>
      {canCreateJob && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground opacity-100 sm:opacity-0 sm:group-hover/agent:opacity-100 sm:focus-visible:opacity-100"
          aria-label={t("windowsAgents.backUp", { name: agent.hostname })}
          title={t("windowsAgents.backUp", { name: agent.hostname })}
          onClick={() => navigate(`/jobs/new/file-backup?agent=${encodeURIComponent(agent.id)}`)}
        >
          <DatabaseBackup className="h-3.5 w-3.5" />
        </Button>
      )}
      {onRemove && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground opacity-100 sm:opacity-0 sm:group-hover/agent:opacity-100 sm:focus-visible:opacity-100"
          aria-label={t("windowsAgents.remove", { name: agent.hostname })}
          title={t("windowsAgents.remove", { name: agent.hostname })}
          onClick={onRemove}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </li>
  );
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation("inventory");
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("windowsAgents.copyFailed"));
    }
  };
  return (
    <div className="flex items-start gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-2">
      <code className="min-w-0 flex-1 break-all font-mono text-xs leading-5">{value}</code>
      <Button
        variant="ghost"
        size="icon-sm"
        className="-my-1 shrink-0 text-muted-foreground"
        aria-label={label}
        title={label}
        onClick={() => void copy()}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
    </div>
  );
}

/** The download: a fresh token, the ready-to-install MSI, and the command for a deployment. */
export function AgentDownloadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, i18n } = useTranslation("inventory");
  const canCreate = useCan("inventory.create");
  const createToken = useWorldStore((s) => s.createAgentRegistrationToken);
  const downloadInstaller = useWorldStore((s) => s.downloadAgentInstaller);
  const [token, setToken] = useState<AgentRegistrationToken | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<"configured" | "plain" | null>(null);
  const asked = useRef(false);

  // One token per opening: it is shown once, and an MSI made with it works until it expires.
  useEffect(() => {
    if (!open) {
      asked.current = false;
      setToken(null);
      setTokenError(null);
      return;
    }
    if (!canCreate || asked.current) return;
    asked.current = true;
    void createToken().then((outcome) => {
      if (outcome.ok) setToken(outcome.value);
      else setTokenError(outcome.message);
    });
  }, [open, canCreate, createToken]);

  const download = async (kind: "configured" | "plain") => {
    setDownloading(kind);
    try {
      let outcome = await downloadInstaller(kind === "configured" ? token?.token : undefined);
      if (!outcome.ok && kind === "configured" && outcome.code === "agent_installer_not_configurable") {
        toast.info(t("windowsAgents.plainInstead"), { description: outcome.message });
        outcome = await downloadInstaller();
      }
      if (outcome.ok) {
        downloadBlob(outcome.value.filename, outcome.value.blob);
      } else {
        toast.error(t("windowsAgents.downloadFailed"), { description: outcome.message });
      }
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" lightDismiss>
        <DialogHeader>
          <DialogTitle>{t("windowsAgents.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("windowsAgents.dialogDescription")}</DialogDescription>
        </DialogHeader>

        {!canCreate ? (
          <p className="text-sm text-muted-foreground">{t("windowsAgents.notAllowed")}</p>
        ) : tokenError ? (
          <p className="text-sm text-danger-text">{tokenError}</p>
        ) : !token ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t("windowsAgents.preparing")}
          </p>
        ) : (
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t("windowsAgents.stepDownload")}</h3>
              <Button onClick={() => void download("configured")} disabled={downloading !== null}>
                {downloading === "configured" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {t("windowsAgents.downloadMsi")}
              </Button>
              <p className="text-sm text-muted-foreground">
                {t("windowsAgents.stepInstall")}{" "}
                <span className="whitespace-nowrap">
                  {t("windowsAgents.validUntil")} {formatMoment(token.expiresAt, i18n.language)}.
                </span>
              </p>
              {!token.installerAvailable && (
                <p className="text-sm text-warning-text">{t("windowsAgents.noInstaller")}</p>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{t("windowsAgents.deployTitle")}</h3>
              <p className="text-sm text-muted-foreground">{t("windowsAgents.deployText")}</p>
              <CopyValue value={token.installCommand} label={t("windowsAgents.copyCommand")} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => void download("plain")}
                disabled={downloading !== null}
              >
                {downloading === "plain" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {t("windowsAgents.downloadPlain")}
              </Button>
            </section>

            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">{t("windowsAgents.server")}</dt>
              <dd className="nums break-all">{token.serverUrl}</dd>
              <dt className="text-muted-foreground">{t("windowsAgents.fingerprint")}</dt>
              <dd className="nums break-all text-xs leading-5">{token.thumbprint ?? t("windowsAgents.noFingerprint")}</dd>
            </dl>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common:actions.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoveAgentDialog({ agent, onClose }: { agent: WindowsAgent | null; onClose: () => void }) {
  const { t } = useTranslation("inventory");
  const deleteAgent = useWorldStore((s) => s.deleteAgent);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const outcome = await deleteAgent(id);
      if (!outcome.ok) throw new Error(outcome.message);
    },
    onSuccess: () => {
      toast.success(t("windowsAgents.removed", { name: agent?.hostname ?? "" }));
      void queryClient.invalidateQueries({ queryKey: qk.agents });
      onClose();
    },
    onError: (err) => toast.error(t("windowsAgents.removeFailed"), { description: (err as Error).message }),
  });
  return (
    <Dialog open={agent !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" lightDismiss>
        <DialogHeader>
          <DialogTitle>{t("windowsAgents.removeTitle", { name: agent?.hostname ?? "" })}</DialogTitle>
          <DialogDescription>{t("windowsAgents.removeText")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={remove.isPending}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => agent && remove.mutate(agent.id)}
            disabled={remove.isPending}
          >
            {remove.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("windowsAgents.removeConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
