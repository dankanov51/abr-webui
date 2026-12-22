// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/* Which Windows machines a job backs up, and what of them: shared by the
 * Windows file backup form and the Windows part of a backup job (a group). */
import type React from "react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Monitor, Search } from "@/lib/icons";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAgents } from "@/features/inventory/components/WindowsAgents";
import { cn } from "@/lib/utils";
import type { FileBackupMachine, FileBackupSettings, WindowsAgent } from "@/types";

export const FILE_BACKUP_KEEP = { min: 1, max: 3650, default: 14 };
/** Days between the full backups of a job that takes only changes; 0: the first alone is full. */
export const FILE_BACKUP_FULL_EVERY = { min: 0, max: 3650, default: 0 };
/** The first agent that can leave out unchanged files. An older one sends all, and the run is stored as a full. */
const CHANGES_AGENT = [1, 3];

/** What a new job leaves out unless the form says otherwise: temporary files and the profile's caches. */
const DEFAULT_EXCLUDES = ["*.tmp", "~$*", "Thumbs.db", "C:\\Users\\*\\AppData\\Local\\Temp"];
/** A folder on one of the machine's drives, as the server takes it. */
const WINDOWS_PATH = /^[A-Za-z]:\\(?:[^<>:"/\\|?*\x00-\x1f]+\\?)*$/;
/** From this many machines on, the list has a search field. */
const SEARCH_FROM = 9;

function agentTakesChanges(version: string): boolean {
  const [major = 0, minor = 0] = version.split(".").map((part) => Number.parseInt(part, 10) || 0);
  return major > CHANGES_AGENT[0] || (major === CHANGES_AGENT[0] && minor >= CHANGES_AGENT[1]);
}

/** One per line; empty lines and repeats are dropped. */
function lines(text: string): string[] {
  return [...new Set(text.split(/[\r\n;]+/).map((line) => line.trim()).filter(Boolean))];
}

/** The fields as typed. */
export interface WindowsFilesForm {
  agentIds: string[];
  paths: string;
  excludes: string;
  keep: string;
  fullEveryDays: string;
}

export function windowsFilesForm(
  stored: FileBackupSettings | undefined,
  defaults: { agentIds?: string[]; fullEveryDays?: number } = {},
): WindowsFilesForm {
  return {
    agentIds: stored?.agents.map((agent) => agent.id) ?? defaults.agentIds ?? [],
    paths: (stored?.paths.length ? stored.paths : ["C:\\Users"]).join("\n"),
    excludes: (stored?.excludes ?? DEFAULT_EXCLUDES).join("\n"),
    keep: String(stored?.keep ?? FILE_BACKUP_KEEP.default),
    fullEveryDays: String(stored?.fullEveryDays ?? defaults.fullEveryDays ?? FILE_BACKUP_FULL_EVERY.default),
  };
}

/** What the fields say, and what is wrong with them. */
export function useWindowsFiles(form: WindowsFilesForm, takesChanges: boolean) {
  const { t } = useTranslation("jobs");
  const paths = lines(form.paths).map((path) => (/^[A-Za-z]:$/.test(path) ? `${path}\\` : path));
  const badPath = paths.find((path) => !WINDOWS_PATH.test(path) || path.includes("\\..\\") || path.endsWith("\\.."));
  const keep = Number(form.keep);
  const keepValid = Number.isInteger(keep) && keep >= FILE_BACKUP_KEEP.min && keep <= FILE_BACKUP_KEEP.max;
  const fullEvery = form.fullEveryDays.trim() === "" ? NaN : Number(form.fullEveryDays);
  const fullEveryValid =
    Number.isInteger(fullEvery) && fullEvery >= FILE_BACKUP_FULL_EVERY.min && fullEvery <= FILE_BACKUP_FULL_EVERY.max;
  return {
    paths,
    badPath,
    excludes: lines(form.excludes),
    keep,
    keepValid,
    // Hidden in full mode, where it changes nothing: whatever it was stays
    fullEveryDays: fullEveryValid ? fullEvery : FILE_BACKUP_FULL_EVERY.default,
    fullEveryValid,
    errors: [
      paths.length === 0 && t("fileBackup.errors.paths"),
      badPath && t("fileBackup.errors.badPath", { path: badPath }),
      !keepValid && t("fileBackup.errors.keep", { min: FILE_BACKUP_KEEP.min, max: FILE_BACKUP_KEEP.max }),
      takesChanges && !fullEveryValid && t("fileBackup.errors.fullEvery", { max: FILE_BACKUP_FULL_EVERY.max }),
    ].filter((error): error is string => Boolean(error)),
  };
}

export type WindowsFilesValue = ReturnType<typeof useWindowsFiles>;

/** Says which of the chosen machines store every run as a full, since their agent is too old for changes. */
export function useOldAgentsWarning(agentIds: string[], takesChanges: boolean): string | null {
  const { t } = useTranslation("jobs");
  const { data: agents = [] } = useAgents();
  const old = agents.filter((agent) => agentIds.includes(agent.id) && !agentTakesChanges(agent.agentVersion));
  if (!takesChanges || !old.length) return null;
  return old.length === 1
    ? t("backupMode.agentTooOld", { name: old[0].hostname, version: old[0].agentVersion })
    : t("backupMode.agentsTooOld", { names: old.map((agent) => agent.hostname).join(", ") });
}

/** The Windows machines with the backup agent, to pick any number of, also none. */
export function MachinePicker({
  selected,
  onChange,
  stored = [],
}: {
  selected: string[];
  onChange: (agentIds: string[]) => void;
  /** The machines the job has: one gone from the inventory is only named there. */
  stored?: FileBackupMachine[];
}) {
  const { t } = useTranslation("jobs");
  const { data: agents, isLoading } = useAgents();
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const known = new Set((agents ?? []).map((agent) => agent.id));
    const gone = agents ? stored.filter((machine) => !known.has(machine.id)) : [];
    return [
      ...(agents ?? []).map((agent) => ({ id: agent.id, name: agent.hostname, agent: agent as WindowsAgent | null })),
      ...gone.map((machine) => ({ id: machine.id, name: machine.name ?? machine.id, agent: null })),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }, [agents, stored]);
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((row) => row.name.toLowerCase().includes(q)) : rows;
  const chosen = new Set(selected);
  const shownChosen = shown.filter((row) => chosen.has(row.id)).length;

  if (isLoading) return <p className="text-sm text-muted-foreground">{t("fileBackup.form.loadingMachines")}</p>;
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t("fileBackup.form.noMachine")}</p>;

  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange([...next]);
  };

  return (
    <div className="space-y-3" data-testid="machine-picker">
      {rows.length >= SEARCH_FROM && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("machines.search")}
            aria-label={t("machines.search")}
            className="pl-9"
          />
        </div>
      )}
      <div className="max-h-80 overflow-y-auto border border-border">
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("machines.noMatch", { query })}</p>
        ) : (
          <>
            <label className="sticky top-0 z-10 flex cursor-pointer items-center gap-2 border-b border-border/50 bg-card px-3 py-1.5">
              <Checkbox
                checked={shownChosen === shown.length ? true : shownChosen ? "indeterminate" : false}
                onCheckedChange={() => setMany(shown.map((row) => row.id), shownChosen !== shown.length)}
                aria-label={t("machines.selectAll")}
              />
              <span className="text-xs font-semibold">{t("fileBackup.form.machines")}</span>
              <span className="nums text-[11px] text-muted-foreground">
                {shownChosen}/{shown.length}
              </span>
            </label>
            {shown.map(({ id, name, agent }) => (
              <label
                key={id}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 px-3 py-1.5 transition-colors hover:bg-muted/40",
                  chosen.has(id) && "bg-primary/[0.04]",
                )}
              >
                <Checkbox
                  checked={chosen.has(id)}
                  onCheckedChange={(on) => setMany([id], on === true)}
                  aria-label={t("scope.selectVm", { name })}
                />
                <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    {name}
                    {agent?.status === "offline" && (
                      <span className="text-xs text-muted-foreground"> · {t("fileBackup.form.offline")}</span>
                    )}
                  </span>
                  <span className={cn("block truncate text-xs", agent ? "text-muted-foreground" : "text-warning-text")}>
                    {agent ? agent.osName : t("objects.noLongerInInventory")}
                  </span>
                </span>
                {agent && agent.volumes.length > 0 && (
                  <span className="hidden shrink-0 font-mono text-xs text-muted-foreground sm:block">
                    {agent.volumes.map((volume) => volume.mountPoint).join("  ")}
                  </span>
                )}
              </label>
            ))}
          </>
        )}
      </div>
      <p className="flex items-center gap-1.5 bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
        <Badge variant={selected.length ? "default" : "outline"}>{selected.length}</Badge>
        {selected.length ? t("machines.selected", { count: selected.length }) : t("machines.addLater")}
      </p>
    </div>
  );
}

/** A plain multi-line field, styled as the console's inputs. */
function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      spellCheck={false}
      autoComplete="off"
      rows={4}
      {...props}
      className={cn(
        "block w-full resize-y border border-input bg-background/40 px-3 py-2 font-mono text-sm leading-5 transition-colors duration-250",
        "placeholder:text-muted-foreground",
        className,
      )}
    />
  );
}

interface FieldProps {
  form: WindowsFilesForm;
  value: WindowsFilesValue;
  onChange: (patch: Partial<WindowsFilesForm>) => void;
}

export function PathsField({ form, value, onChange, touched }: FieldProps & { touched: boolean }) {
  const { t } = useTranslation("jobs");
  return (
    <>
      <Textarea
        id="file-job-paths"
        className={cn(touched && (value.paths.length === 0 || value.badPath) && "border-danger")}
        value={form.paths}
        aria-label={t("fileBackup.form.paths")}
        onChange={(e) => onChange({ paths: e.target.value })}
        placeholder={"C:\\Users\nD:\\Data"}
      />
      {value.badPath && <p className="text-xs text-danger">{t("fileBackup.errors.badPath", { path: value.badPath })}</p>}
    </>
  );
}

export function ExcludesField({ form, onChange }: Pick<FieldProps, "form" | "onChange">) {
  const { t } = useTranslation("jobs");
  return (
    <Textarea
      id="file-job-excludes"
      value={form.excludes}
      aria-label={t("fileBackup.form.excludes")}
      onChange={(e) => onChange({ excludes: e.target.value })}
    />
  );
}

export function KeepField({ form, value, onChange }: FieldProps) {
  const { t } = useTranslation("jobs");
  return (
    <div className="flex items-center gap-2">
      <Input
        id="file-job-keep"
        type="number"
        inputMode="numeric"
        min={FILE_BACKUP_KEEP.min}
        max={FILE_BACKUP_KEEP.max}
        className={cn("w-28", !value.keepValid && "border-danger")}
        value={form.keep}
        aria-label={t("fileBackup.form.keep")}
        onChange={(e) => onChange({ keep: e.target.value })}
      />
      <span className="text-sm text-muted-foreground">
        {t("fileBackup.form.keepUnit", { count: value.keepValid ? value.keep : 0 })}
      </span>
    </div>
  );
}

export function FullEveryField({ form, value, onChange }: FieldProps) {
  const { t } = useTranslation("jobs");
  return (
    <div className="space-y-1.5">
      <Label htmlFor="file-job-full-every">{t("fileBackup.form.fullEvery")}</Label>
      <div className="flex items-center gap-2">
        <Input
          id="file-job-full-every"
          type="number"
          inputMode="numeric"
          min={FILE_BACKUP_FULL_EVERY.min}
          max={FILE_BACKUP_FULL_EVERY.max}
          className={cn("w-28", !value.fullEveryValid && "border-danger")}
          value={form.fullEveryDays}
          onChange={(e) => onChange({ fullEveryDays: e.target.value })}
        />
        <span className="text-sm text-muted-foreground">
          {t("fileBackup.form.fullEveryUnit", { count: value.fullEveryValid ? value.fullEveryDays : 0 })}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{t("fileBackup.form.fullEveryHint")}</p>
    </div>
  );
}
