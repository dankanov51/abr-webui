// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/**
 * A Windows machine's backup only: write the selection back to a machine with
 * the agent, where each file was or below a folder, keeping or replacing the
 * files that are there. The agent fetches the files from the backup server and
 * writes them; Activity follows the restore (abr-core doc/WindowsAgent.md).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Loader2, RotateCcw } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { useAgents } from "@/features/inventory/components/WindowsAgents";
import type { FileSession, SelectionSize } from "@/types/flr";
import type { SelectedItem } from "./FileBrowser";
import { flrRefusal, formatBytes, useFlr } from "./lib";

/** A folder on a drive of the machine, as the backup server takes it: D:\Restore, not a share. */
const TARGET_FOLDER = /^[A-Za-z]:[\\/](?:[^<>:"|?*\x00-\x1f]+[\\/]?)*$/;

export function RestoreToAgentDialog({
  open,
  onOpenChange,
  session,
  items,
  size,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: FileSession;
  items: SelectedItem[];
  size: SelectionSize | null;
}) {
  const { t } = useTranslation("restore");
  const flr = useFlr();
  const { data: agents = [] } = useAgents();
  const [agentId, setAgentId] = useState(session.vmId ?? "");
  const [where, setWhere] = useState<"original" | "folder">("folder");
  const [folder, setFolder] = useState("C:\\Restore");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAgentId(session.vmId ?? "");
      setWhere("folder");
      setFolder("C:\\Restore");
      setOverwrite(false);
      setStarted(null);
    }
  }, [open, session.vmId]);

  const folderOk = where === "original" || (TARGET_FOLDER.test(folder.trim()) && !folder.includes(".."));
  const agent = agents.find((a) => a.id === agentId);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await flr.restoreToAgent(session.id, {
        items: items.map((i) => i.item),
        targetFolder: where === "folder" ? folder.trim() : null,
        overwrite,
        agentId: agentId || undefined,
      });
      setStarted(result.sessionId);
      toast.success(t("flr.toAgent.started", { name: agent?.hostname ?? session.vmName }));
    } catch (err) {
      toast.error(t("flr.toAgent.failed"), { description: flrRefusal(err).message ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("flr.toAgent.title", { count: items.length })}</DialogTitle>
          <DialogDescription>
            {size
              ? t(size.complete ? "flr.selection.size" : "flr.selection.sizeAtLeast", {
                  files: size.files,
                  folders: size.folders,
                  bytes: formatBytes(size.bytes),
                })
              : t("flr.download.sizeUnknown")}
          </DialogDescription>
        </DialogHeader>

        {started ? (
          <div className="space-y-3 text-sm" data-testid="file-restore-started">
            <p>{t("flr.toAgent.startedText", { name: agent?.hostname ?? session.vmName })}</p>
            <Button asChild variant="outline" size="sm">
              <Link to={`/activity?session=${encodeURIComponent(started)}`}>{t("flr.toAgent.follow")}</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="restore-agent">{t("flr.toAgent.machine")}</Label>
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger id="restore-agent">
                  <SelectValue placeholder={session.vmName} />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.hostname}
                      {a.id === session.vmId ? ` · ${t("flr.toAgent.sameMachine")}` : ""}
                      {a.status !== "online" ? ` · ${t("agent.offline")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {agent && agent.status !== "online" && (
                <p className="text-[11px] text-warning-text">{t("flr.toAgent.offline")}</p>
              )}
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{t("flr.toAgent.where")}</legend>
              {(["folder", "original"] as const).map((value) => (
                <label
                  key={value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 border px-3 py-2 text-sm",
                    where === value ? "border-primary bg-primary/[0.05]" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="restore-where"
                    className="mt-1"
                    checked={where === value}
                    onChange={() => setWhere(value)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{t(`flr.toAgent.${value}`)}</span>
                    <span className="block text-xs text-muted-foreground">{t(`flr.toAgent.${value}Hint`)}</span>
                    {value === "folder" && where === "folder" && (
                      <Input
                        value={folder}
                        onChange={(e) => setFolder(e.target.value)}
                        className="mt-2"
                        aria-label={t("flr.toAgent.folder")}
                        aria-invalid={!folderOk}
                      />
                    )}
                  </span>
                </label>
              ))}
              {!folderOk && <p className="text-[11px] text-danger-text">{t("flr.toAgent.folderInvalid")}</p>}
            </fieldset>

            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={overwrite} onCheckedChange={(v) => setOverwrite(v === true)} className="mt-0.5" />
              <span>
                <span className="block">{t("flr.toAgent.overwrite")}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(overwrite ? "flr.toAgent.overwriteOn" : "flr.toAgent.overwriteOff")}
                </span>
              </span>
            </label>
            {overwrite && where === "original" && (
              <p className="border border-warning/40 bg-warning/[0.06] px-3 py-2 text-xs text-warning-text">
                {t("flr.toAgent.replaceWarning")}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {started ? t("common:actions.close") : t("common:actions.cancel")}
          </Button>
          {!started && (
            <Button
              onClick={() => void submit()}
              disabled={busy || items.length === 0 || !folderOk || !agentId}
              data-testid="file-restore-start"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              {t("flr.toAgent.start")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
