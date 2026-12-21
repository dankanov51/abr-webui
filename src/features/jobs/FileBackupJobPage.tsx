// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import type React from "react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertCircle, Clock, Database, DatabaseBackup, Filter, FolderOpen, Layers, Monitor, Play } from "@/lib/icons";
import { PageHeader } from "@/components/PageHeader";
import { NotPermitted } from "@/components/FeatureUnavailable";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { useAgents } from "@/features/inventory/components/WindowsAgents";
import { resourceNameErrorKey, resourceNameProblem } from "@/lib/resource-name";
import { nextFullBackupRun } from "@/lib/schedule";
import { displayTimeZone, formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { apiErrorMessage, fullScheduleKey } from "@/services/api.http";
import { useCan } from "@/store/permissions";
import { useWorldStore } from "@/store/world";
import type { BackupJob, BackupMode, FileBackupJobInput } from "@/types";
import { FormCard, ScheduleFields } from "./ConfigBackupJobPage";
import { BackupModePicker } from "./components/BackupModeFields";
import { ToggleRow, WizardSkeleton } from "./components/FormBits";
import { fullScheduleForm, toFullSchedule, type FullScheduleForm } from "./components/FullScheduleFields";
import { SummaryRow } from "./components/JobSummaryPanel";
import { fullScheduleLabel, uniqueJobName } from "./lib";

/** A plain multi-line field, styled as the console's inputs. */
function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      spellCheck={false}
      autoComplete="off"
      {...props}
      className={cn(
        "block w-full resize-y border border-input bg-background/40 px-3 py-2 leading-5 transition-colors duration-250",
        "placeholder:text-muted-foreground",
        className,
      )}
    />
  );
}

export const FILE_BACKUP_KEEP = { min: 1, max: 3650, default: 14 };
/** Days between the full backups of a job that takes only changes; 0: the first alone is full. */
export const FILE_BACKUP_FULL_EVERY = { min: 0, max: 3650, default: 0 };
/** The first agent that can leave out unchanged files. An older one sends all, and the run is stored as a full. */
const CHANGES_AGENT = [1, 3];

function agentTakesChanges(version: string): boolean {
  const [major = 0, minor = 0] = version.split(".").map((part) => Number.parseInt(part, 10) || 0);
  return major > CHANGES_AGENT[0] || (major === CHANGES_AGENT[0] && minor >= CHANGES_AGENT[1]);
}

/** What a new job leaves out unless the form says otherwise: temporary files and the profile's caches. */
const DEFAULT_EXCLUDES = ["*.tmp", "~$*", "Thumbs.db", "C:\\Users\\*\\AppData\\Local\\Temp"];
/** A folder on one of the machine's drives, as the server takes it. */
const WINDOWS_PATH = /^[A-Za-z]:\\(?:[^<>:"/\\|?*\x00-\x1f]+\\?)*$/;

/** One per line; empty lines and repeats are dropped. */
function lines(text: string): string[] {
  return [...new Set(text.split(/[\r\n;]+/).map((line) => line.trim()).filter(Boolean))];
}

/**
 * The form of a file-backup job: which Windows machine (one with the backup
 * agent), which folders and exclusions, into which repository, how many
 * backups to keep and when. The machine is chosen when the job is made.
 */
export default function FileBackupJobPage() {
  const { t } = useTranslation("jobs");
  const { jobId } = useParams<{ jobId: string }>();
  const ready = useWorldStore((s) => s.ready);
  const existing = useWorldStore((s) => (jobId ? s.jobs.find((j) => j.id === jobId) : undefined));
  const canCreate = useCan("job.create");
  const canEdit = useCan("job.edit");
  if (jobId ? !canEdit : !canCreate) return <NotPermitted />;
  if (!ready) return <WizardSkeleton title={t("create.loadingJob")} />;
  if (jobId && !existing?.fileBackup) return <Navigate to="/jobs" replace />;
  return <FileBackupForm existing={existing} />;
}

interface FormState {
  name: string;
  description: string;
  agentId: string;
  repositoryId: string;
  paths: string;
  excludes: string;
  keep: string;
  backupMode: BackupMode;
  fullEveryDays: string;
  schedule: FullScheduleForm;
  enabled: boolean;
}

function FileBackupForm({ existing }: { existing?: BackupJob }) {
  const { t } = useTranslation("jobs");
  const { t: tNav } = useTranslation("nav");
  const { t: tCommon } = useTranslation("common");
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const jobs = useWorldStore((s) => s.jobs);
  const repositories = useWorldStore((s) => s.repositories);
  const createJob = useWorldStore((s) => s.createFileBackupJob);
  const updateJob = useWorldStore((s) => s.updateFileBackupJob);
  const runJob = useWorldStore((s) => s.runJob);
  const canStart = useCan("job.start");
  const { data: agents = [], isLoading: agentsLoading } = useAgents();
  const stored = existing?.fileBackup;
  // Repositories the server can keep file backups in: folders and S3, not NFS
  const usable = useMemo(() => repositories.filter((r) => r.type !== "nfs"), [repositories]);

  const [form, setForm] = useState<FormState>(() => {
    const agentId = stored?.agent.id ?? search.get("agent") ?? "";
    const agentName = agents.find((a) => a.id === agentId)?.hostname;
    return {
      name:
        existing?.name ??
        uniqueJobName(agentName ? `Files ${agentName}` : "Windows files", new Set(jobs.map((j) => j.name.trim().toLowerCase()))),
      description: existing?.description ?? "",
      agentId,
      repositoryId: stored?.repository.id ?? (usable.length === 1 ? usable[0].id : ""),
      paths: (stored?.paths ?? ["C:\\Users"]).join("\n"),
      excludes: (stored?.excludes ?? DEFAULT_EXCLUDES).join("\n"),
      keep: String(stored?.keep ?? FILE_BACKUP_KEEP.default),
      backupMode: stored?.backupMode ?? "full",
      fullEveryDays: String(stored?.fullEveryDays ?? FILE_BACKUP_FULL_EVERY.default),
      schedule: {
        ...fullScheduleForm(stored?.schedule, { on: true, frequency: "daily", atTime: "22:00", daysOfWeek: [1, 2, 3, 4, 5], dayOfMonth: 1 }),
        on: existing ? Boolean(stored?.schedule) : true,
      },
      enabled: existing ? existing.state !== "disabled" : true,
    };
  });
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const setSchedule = (patch: Partial<FullScheduleForm>) => setForm((f) => ({ ...f, schedule: { ...f.schedule, ...patch } }));

  const agent = agents.find((a) => a.id === form.agentId);
  const agentName = stored?.agent.name ?? agent?.hostname ?? null;
  const repository = repositories.find((r) => r.id === form.repositoryId);
  const paths = lines(form.paths).map((path) => (/^[A-Za-z]:$/.test(path) ? `${path}\\` : path));
  const excludes = lines(form.excludes);

  /* ------------------------------ validation ----------------------------- */
  const nameProblem = resourceNameProblem(form.name);
  const nameErrorKey = resourceNameErrorKey(nameProblem);
  const nameError = nameProblem ? (nameErrorKey ? tCommon(nameErrorKey) : t("create.errors.name")) : null;
  const badPath = paths.find((path) => !WINDOWS_PATH.test(path) || path.includes("\\..\\") || path.endsWith("\\.."));
  const keep = Number(form.keep);
  const keepValid = Number.isInteger(keep) && keep >= FILE_BACKUP_KEEP.min && keep <= FILE_BACKUP_KEEP.max;
  const takesChanges = form.backupMode !== "full";
  const fullEvery = form.fullEveryDays.trim() === "" ? NaN : Number(form.fullEveryDays);
  const fullEveryValid =
    Number.isInteger(fullEvery) && fullEvery >= FILE_BACKUP_FULL_EVERY.min && fullEvery <= FILE_BACKUP_FULL_EVERY.max;
  const errors = [
    nameError,
    !existing && !form.agentId && t("fileBackup.errors.agent"),
    !form.repositoryId && t("fileBackup.errors.repository"),
    paths.length === 0 && t("fileBackup.errors.paths"),
    badPath && t("fileBackup.errors.badPath", { path: badPath }),
    !keepValid && t("fileBackup.errors.keep", { min: FILE_BACKUP_KEEP.min, max: FILE_BACKUP_KEEP.max }),
    takesChanges && !fullEveryValid && t("fileBackup.errors.fullEvery", { max: FILE_BACKUP_FULL_EVERY.max }),
    form.schedule.on && form.schedule.frequency === "weekly" && !form.schedule.daysOfWeek.length && t("create.errors.scheduleDays"),
  ].filter((error): error is string => Boolean(error));

  const schedule = form.schedule.on ? toFullSchedule(form.schedule, true) : null;
  const firstRun = !form.enabled
    ? t("configBackup.firstRun.disabled")
    : !schedule
      ? t("create.firstRun.manual")
      : (() => {
          const next = nextFullBackupRun({ ...schedule, timezone: schedule.timezone || displayTimeZone() }, new Date());
          return next ? formatDateTime(next, { weekday: true }) : tCommon("generic.na");
        })();

  const submit = async (runNow: boolean) => {
    setTouched(true);
    if (errors.length) return;
    setSubmitting(true);
    const input: FileBackupJobInput = {
      name: form.name,
      description: form.description.trim(),
      repositoryId: form.repositoryId,
      paths,
      excludes,
      keep,
      backupMode: form.backupMode,
      // Hidden in full mode, where it changes nothing: whatever it was stays
      fullEveryDays: takesChanges || fullEveryValid ? fullEvery : FILE_BACKUP_FULL_EVERY.default,
      schedule,
      enabled: form.enabled,
    };
    try {
      if (existing) {
        // An unchanged schedule stays out: sending it moves the next run.
        const before = stored?.schedule ? { ...stored.schedule, enabled: true } : null;
        if (fullScheduleKey(before) === fullScheduleKey(schedule)) delete input.schedule;
        await updateJob(existing.id, input);
        toast.success(t("create.toast.updated"), { description: input.name });
        navigate(`/jobs/${existing.id}`);
        return;
      }
      const job = await createJob({ ...input, agentId: form.agentId });
      const started = runNow ? await runJob(job.id) : null;
      toast.success(t(started ? "create.toast.createdRun" : "create.toast.created", { name: job.name }), {
        description: `${job.scopeSummary} · ${schedule ? fullScheduleLabel(schedule) : t("schedule.manual")}`,
      });
      if (runNow && !started) toast.error(t("toast.runRefused", { name: job.name }), { description: t("toast.runRefusedDesc") });
      navigate(`/jobs/${job.id}`);
    } catch (err) {
      toast.error(t("create.toast.rejected"), { description: apiErrorMessage(err) ?? t("create.toast.rejectedDesc") });
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        backTo={existing ? { href: `/jobs/${existing.id}`, label: existing.name } : { href: "/jobs", label: tNav("backups") }}
        title={t(existing ? "fileBackup.form.editTitle" : "fileBackup.form.title")}
        description={t("fileBackup.form.description")}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="space-y-1.5">
                <Label htmlFor="file-job-name">{t("create.jobName")}</Label>
                <Input
                  id="file-job-name"
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  aria-invalid={nameError !== null}
                  className={cn(nameError && "border-danger")}
                />
                {nameError && <p className="text-xs text-danger">{nameError}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="file-job-description">{t("configBackup.form.descriptionLabel")}</Label>
                <Input id="file-job-description" value={form.description} onChange={(e) => set({ description: e.target.value })} />
              </div>
            </CardContent>
          </Card>

          <FormCard icon={Monitor} title={t("fileBackup.form.machine")} hint={t(existing ? "fileBackup.form.machineFixed" : "fileBackup.form.machineHint")}>
            {existing ? (
              <p className="text-sm font-medium">{agentName ?? stored?.agent.id ?? "—"}</p>
            ) : agentsLoading ? (
              <p className="text-sm text-muted-foreground">{t("fileBackup.form.loadingMachines")}</p>
            ) : agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("fileBackup.form.noMachine")}</p>
            ) : (
              <Select
                value={form.agentId}
                onValueChange={(agentId) => {
                  const host = agents.find((a) => a.id === agentId)?.hostname;
                  const taken = new Set(jobs.map((j) => j.name.trim().toLowerCase()));
                  set({ agentId, ...(host && !touched ? { name: uniqueJobName(`Files ${host}`, taken) } : {}) });
                }}
              >
                <SelectTrigger className="sm:w-80" aria-label={t("fileBackup.form.machine")}>
                  <SelectValue placeholder={t("fileBackup.form.chooseMachine")} />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.hostname} · {a.osName}
                      {a.status === "offline" ? ` (${t("fileBackup.form.offline")})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {agent && agent.volumes.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("fileBackup.form.drives", { drives: agent.volumes.map((v) => v.mountPoint).join("  ") })}
              </p>
            )}
          </FormCard>

          <FormCard icon={FolderOpen} title={t("fileBackup.form.paths")} hint={t("fileBackup.form.pathsHint")}>
            <Textarea
              id="file-job-paths"
              rows={4}
              className={cn("font-mono text-sm", touched && (paths.length === 0 || badPath) && "border-danger")}
              value={form.paths}
              aria-label={t("fileBackup.form.paths")}
              onChange={(e) => set({ paths: e.target.value })}
              placeholder={"C:\\Users\nD:\\Data"}
            />
            {badPath && <p className="text-xs text-danger">{t("fileBackup.errors.badPath", { path: badPath })}</p>}
          </FormCard>

          <FormCard icon={Filter} title={t("fileBackup.form.excludes")} hint={t("fileBackup.form.excludesHint")}>
            <Textarea
              id="file-job-excludes"
              rows={4}
              className="font-mono text-sm"
              value={form.excludes}
              aria-label={t("fileBackup.form.excludes")}
              onChange={(e) => set({ excludes: e.target.value })}
            />
          </FormCard>

          <FormCard icon={Database} title={t("fileBackup.form.repository")} hint={t("fileBackup.form.repositoryHint")}>
            {usable.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("fileBackup.form.noRepository")}</p>
            ) : (
              <Select value={form.repositoryId} onValueChange={(repositoryId) => set({ repositoryId })}>
                <SelectTrigger className="sm:w-80" aria-label={t("fileBackup.form.repository")}>
                  <SelectValue placeholder={t("fileBackup.form.chooseRepository")} />
                </SelectTrigger>
                <SelectContent>
                  {usable.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormCard>

          <FormCard icon={DatabaseBackup} title={t("backupMode.title")}>
            <BackupModePicker
              value={form.backupMode}
              onChange={(backupMode) => set({ backupMode })}
              note={t(`backupMode.files.${form.backupMode}`)}
              warning={
                takesChanges && agent && !agentTakesChanges(agent.agentVersion)
                  ? t("backupMode.agentTooOld", { name: agent.hostname, version: agent.agentVersion })
                  : form.backupMode === "incremental" && fullEvery === 0
                    ? t("backupMode.filesNoFulls")
                    : null
              }
            />
            {takesChanges && (
              <div className="space-y-1.5">
                <Label htmlFor="file-job-full-every">{t("fileBackup.form.fullEvery")}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="file-job-full-every"
                    type="number"
                    inputMode="numeric"
                    min={FILE_BACKUP_FULL_EVERY.min}
                    max={FILE_BACKUP_FULL_EVERY.max}
                    className={cn("w-28", !fullEveryValid && "border-danger")}
                    value={form.fullEveryDays}
                    onChange={(e) => set({ fullEveryDays: e.target.value })}
                  />
                  <span className="text-sm text-muted-foreground">
                    {t("fileBackup.form.fullEveryUnit", { count: fullEveryValid ? fullEvery : 0 })}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{t("fileBackup.form.fullEveryHint")}</p>
              </div>
            )}
          </FormCard>

          <FormCard icon={Layers} title={t("fileBackup.form.keep")} hint={t(takesChanges ? "fileBackup.form.keepHintChanges" : "fileBackup.form.keepHint")}>
            <div className="flex items-center gap-2">
              <Input
                id="file-job-keep"
                type="number"
                inputMode="numeric"
                min={FILE_BACKUP_KEEP.min}
                max={FILE_BACKUP_KEEP.max}
                className={cn("w-28", !keepValid && "border-danger")}
                value={form.keep}
                aria-label={t("fileBackup.form.keep")}
                onChange={(e) => set({ keep: e.target.value })}
              />
              <span className="text-sm text-muted-foreground">{t("fileBackup.form.keepUnit", { count: keepValid ? keep : 0 })}</span>
            </div>
          </FormCard>

          <FormCard icon={Clock} title={t("create.howOften")}>
            <ScheduleFields value={form.schedule} stored={stored?.schedule} onChange={setSchedule} />
            <ToggleRow
              label={t("configBackup.form.enabled")}
              hint={t(form.enabled ? "configBackup.form.enabledHint" : "configBackup.form.disabledHint")}
              checked={form.enabled}
              onChange={(enabled) => set({ enabled })}
            />
          </FormCard>
        </div>

        <div className="lg:col-span-4">
          <Card className="overflow-hidden lg:sticky lg:top-4">
            <div className="border-b border-border bg-muted/20 px-4 py-3">
              <p className="label-overline">{t(existing ? "summary.reviewChanges" : "summary.yourNewJob")}</p>
              <p className="mt-0.5 truncate text-sm font-semibold">{form.name || t("summary.untitled")}</p>
            </div>
            <div className="space-y-3 p-4">
              <SummaryRow icon={Monitor} label={t("fileBackup.form.machine")} wrap>
                <span className="font-medium">{agentName ?? tCommon("generic.na")}</span>
              </SummaryRow>
              <SummaryRow icon={FolderOpen} label={t("fileBackup.form.paths")} wrap>
                <span className="break-all font-medium">{paths.join(", ") || tCommon("generic.na")}</span>
              </SummaryRow>
              <SummaryRow icon={Filter} label={t("fileBackup.form.excludes")} wrap>
                <span className="font-medium">{t("fileBackup.form.excludeCount", { count: excludes.length })}</span>
              </SummaryRow>
              <SummaryRow icon={Database} label={t("fileBackup.form.repository")} wrap>
                <span className="font-medium">{repository?.name ?? stored?.repository.name ?? tCommon("generic.na")}</span>
              </SummaryRow>
              <SummaryRow icon={DatabaseBackup} label={t("backupMode.title")} wrap>
                <span className="font-medium">{t(`runType.${form.backupMode}`)}</span>
              </SummaryRow>
              <SummaryRow icon={Clock} label={t("summary.schedule")} wrap>
                <span className="font-medium">{schedule ? fullScheduleLabel(schedule) : t("schedule.manual")}</span>
              </SummaryRow>
              <SummaryRow icon={Play} label={t(existing ? "configBackup.summary.nextRun" : "summary.firstRun")} wrap>
                <span className="font-medium">{firstRun}</span>
              </SummaryRow>
              <SummaryRow icon={Layers} label={t("fileBackup.form.keep")} wrap>
                <span className="font-medium">{keepValid ? t("fileBackup.form.keepValue", { count: keep }) : tCommon("generic.na")}</span>
              </SummaryRow>

              {touched && errors.length > 0 && (
                <div className="space-y-1 border border-danger/30 bg-danger-subtle/60 p-2.5">
                  {errors.map((error) => (
                    <p key={error} className="flex items-center gap-1.5 text-xs text-danger">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {error}
                    </p>
                  ))}
                </div>
              )}

              <div className="space-y-2 pt-1">
                <Button className="w-full" disabled={submitting} onClick={() => void submit(false)}>
                  {t(existing ? "summary.saveChanges" : "summary.createJob")}
                </Button>
                {!existing && canStart && form.enabled && (
                  <Button variant="outline" className="w-full" disabled={submitting} onClick={() => void submit(true)}>
                    <Play className="h-4 w-4" />
                    {t("summary.createAndRun")}
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
