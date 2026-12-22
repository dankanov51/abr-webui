// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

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
import {
  ExcludesField,
  FullEveryField,
  KeepField,
  MachinePicker,
  PathsField,
  useOldAgentsWarning,
  useWindowsFiles,
  windowsFilesForm,
  type WindowsFilesForm,
} from "./components/WindowsFilesFields";
import { fullScheduleForm, toFullSchedule, type FullScheduleForm } from "./components/FullScheduleFields";
import { SummaryRow } from "./components/JobSummaryPanel";
import { fullScheduleLabel, uniqueJobName } from "./lib";

/**
 * The form of a file-backup job: which Windows machines (ones with the backup
 * agent), which folders and exclusions, into which repository, how many
 * backups to keep and when. The job may start without a machine.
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

interface FormState extends WindowsFilesForm {
  name: string;
  description: string;
  repositoryId: string;
  backupMode: BackupMode;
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
  const { data: agents = [] } = useAgents();
  const stored = existing?.fileBackup;
  // Repositories the server can keep file backups in: folders and S3, not NFS
  const usable = useMemo(() => repositories.filter((r) => r.type !== "nfs"), [repositories]);

  const [form, setForm] = useState<FormState>(() => {
    const preselected = search.get("agent");
    return {
      ...windowsFilesForm(stored, { agentIds: preselected ? [preselected] : [] }),
      name: existing?.name ?? "",
      description: existing?.description ?? "",
      repositoryId: stored?.repository.id ?? (usable.length === 1 ? usable[0].id : ""),
      backupMode: stored?.backupMode ?? "full",
      schedule: {
        ...fullScheduleForm(stored?.schedule, { on: true, frequency: "daily", atTime: "22:00", daysOfWeek: [1, 2, 3, 4, 5], dayOfMonth: 1 }),
        on: existing ? Boolean(stored?.schedule) : true,
      },
      enabled: existing ? existing.state !== "disabled" : true,
    };
  });
  // A new job is named after its machine until a name is typed.
  const [nameEdited, setNameEdited] = useState(!!existing);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const setSchedule = (patch: Partial<FullScheduleForm>) => setForm((f) => ({ ...f, schedule: { ...f.schedule, ...patch } }));

  const machineName = (id: string) =>
    agents.find((a) => a.id === id)?.hostname ?? stored?.agents.find((a) => a.id === id)?.name ?? id;
  const machineNames = form.agentIds.map(machineName).sort((a, b) => a.localeCompare(b));
  const name = nameEdited
    ? form.name
    : uniqueJobName(
        machineNames.length === 1 ? `Files ${machineNames[0]}` : "Windows files",
        new Set(jobs.map((j) => j.name.trim().toLowerCase())),
      );
  const repository = repositories.find((r) => r.id === form.repositoryId);
  const takesChanges = form.backupMode !== "full";
  const files = useWindowsFiles(form, takesChanges);
  const { paths, excludes, keep, keepValid } = files;
  const oldAgents = useOldAgentsWarning(form.agentIds, takesChanges);

  /* ------------------------------ validation ----------------------------- */
  const nameProblem = resourceNameProblem(name);
  const nameErrorKey = resourceNameErrorKey(nameProblem);
  const nameError = nameProblem ? (nameErrorKey ? tCommon(nameErrorKey) : t("create.errors.name")) : null;
  const errors = [
    nameError,
    !form.repositoryId && t("fileBackup.errors.repository"),
    ...files.errors,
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
      name,
      description: form.description.trim(),
      agentIds: form.agentIds,
      repositoryId: form.repositoryId,
      paths,
      excludes,
      keep,
      backupMode: form.backupMode,
      fullEveryDays: files.fullEveryDays,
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
      const job = await createJob(input);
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
                  value={name}
                  onChange={(e) => {
                    setNameEdited(true);
                    set({ name: e.target.value });
                  }}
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

          <FormCard icon={Monitor} title={t("fileBackup.form.machines")} hint={t("fileBackup.form.machinesHint")}>
            <MachinePicker selected={form.agentIds} stored={stored?.agents} onChange={(agentIds) => set({ agentIds })} />
          </FormCard>

          <FormCard icon={FolderOpen} title={t("fileBackup.form.paths")} hint={t("fileBackup.form.pathsHint")}>
            <PathsField form={form} value={files} onChange={set} touched={touched} />
          </FormCard>

          <FormCard icon={Filter} title={t("fileBackup.form.excludes")} hint={t("fileBackup.form.excludesHint")}>
            <ExcludesField form={form} onChange={set} />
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
                oldAgents ??
                (form.backupMode === "incremental" && files.fullEveryValid && files.fullEveryDays === 0
                  ? t("backupMode.filesNoFulls")
                  : null)
              }
            />
            {takesChanges && <FullEveryField form={form} value={files} onChange={set} />}
          </FormCard>

          <FormCard icon={Layers} title={t("fileBackup.form.keep")} hint={t(takesChanges ? "fileBackup.form.keepHintChanges" : "fileBackup.form.keepHint")}>
            <KeepField form={form} value={files} onChange={set} />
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
              <p className="mt-0.5 truncate text-sm font-semibold">{name || t("summary.untitled")}</p>
            </div>
            <div className="space-y-3 p-4">
              <SummaryRow icon={Monitor} label={t("fileBackup.form.machines")} wrap>
                <span className="font-medium">{machineNames.join(", ") || t("machines.noneYet")}</span>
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
                {!existing && canStart && form.enabled && form.agentIds.length > 0 && (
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
