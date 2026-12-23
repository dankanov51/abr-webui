// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import { fileBackupScopeSummary } from "@/services/api.http";
import type {
  AgentBackupPoint,
  AgentRegistrationToken,
  BackupJob,
  FileBackupJobInput,
  FileBackupSettings,
  FileBackupStored,
  Repository,
  WindowsAgent,
} from "@/types";
import { nextRun, plainSchedule } from "./inventoryBackups";

const GiB = 1024 ** 3;

/** The demo's id of a machine's backup: files:sim:<agent>:<time>, which the
 *  demo's file-level restore opens as a Windows machine. */
export const simFilePointId = (agentId: string, at: string) => `files:sim:${agentId}:${at}`;

export function parseSimFilePointId(id: string): { agentId: string; at: string } | null {
  const match = /^files:sim:([^:]+):(.+)$/.exec(id);
  return match ? { agentId: match[1], at: match[2] } : null;
}

/** The demo's Windows machines with a backup agent: a file server and a laptop
 *  that is switched off. Their last reports follow the clock. */
export function createSimAgents() {
  let agents: WindowsAgent[] = [
    {
      id: "sim-agent-fs01",
      hostname: "FS01",
      domain: "corp.example",
      osName: "Windows Server 2022 Standard",
      osVersion: "10.0.20348",
      osKind: "server",
      agentVersion: "1.4.0",
      followsCertificate: true,
      address: "10.0.20.15",
      volumes: [
        { mountPoint: "C:\\", label: "System", fileSystem: "NTFS", sizeBytes: 127 * GiB, freeBytes: 61 * GiB },
        { mountPoint: "D:\\", label: "Shares", fileSystem: "NTFS", sizeBytes: 2048 * GiB, freeBytes: 734 * GiB },
      ],
      registeredAt: "2026-12-01T08:12:00Z",
      lastSeenAt: null,
      status: "online",
    },
    {
      id: "sim-agent-ws17",
      hostname: "WS17",
      domain: "corp.example",
      osName: "Windows 11 Pro",
      osVersion: "10.0.26100",
      osKind: "client",
      agentVersion: "1.2.0",
      followsCertificate: false,
      address: "10.0.30.117",
      volumes: [{ mountPoint: "C:\\", label: "", fileSystem: "NTFS", sizeBytes: 476 * GiB, freeBytes: 212 * GiB }],
      registeredAt: "2026-12-03T14:40:00Z",
      lastSeenAt: "2026-12-19T17:58:00Z",
      status: "offline",
    },
  ];

  return {
    list(): WindowsAgent[] {
      const now = new Date().toISOString();
      return agents.map((a) => (a.status === "online" ? { ...a, lastSeenAt: now } : a));
    },
    remove(id: string): void {
      agents = agents.filter((a) => a.id !== id);
    },
    /** A week of nightly backups of each machine. */
    backups(agentId: string): AgentBackupPoint[] {
      const agent = agents.find((a) => a.id === agentId);
      if (!agent) return [];
      const today = new Date();
      today.setUTCHours(22, 0, 0, 0);
      return Array.from({ length: 7 }, (_, i) => {
        const at = new Date(today.getTime() - (i + 1) * 86_400_000).toISOString();
        // The file server's job is incremental, with a full at the start of the week
        const type = agent.osKind === "server" && i < 6 ? "incremental" : "full";
        return {
          id: simFilePointId(agent.id, at),
          createdAt: at,
          sizeBytes: Math.round((agent.osKind === "server" ? 38 : 6.4) * GiB * (1 - i * 0.01) * (type === "full" ? 1 : 0.03)),
          agentId: agent.id,
          agentName: agent.hostname,
          jobId: `sim-file-job-${agent.id}`,
          jobName: `${agent.hostname} files`,
          repositoryId: "repo-primary",
          repositoryName: "Primary repository",
          paths: agent.osKind === "server" ? ["C:\\Users", "D:\\Shares"] : ["C:\\Users"],
          type,
          restorable: true,
        };
      });
    },
    token(validDays = 7): AgentRegistrationToken {
      const serverUrl = window.location.origin;
      const token = `abrt_demo${Math.random().toString(36).slice(2, 14)}`;
      return {
        id: `sim-token-${Date.now()}`,
        token,
        expiresAt: new Date(Date.now() + validDays * 86_400_000).toISOString(),
        serverUrl,
        thumbprint: null,
        installCommand: `msiexec /i abr-agent.msi /qn SERVER="${serverUrl}" TOKEN="${token}"`,
        installerAvailable: false,
      };
    },
  };
}

/** A file-backup job's record with these settings, as the appliance answers it. */
export function demoFileJob(
  base: Pick<BackupJob, "id" | "name" | "description" | "createdAt"> & Partial<BackupJob>,
  settings: FileBackupSettings,
  enabled: boolean,
): BackupJob {
  return {
    vmIds: [],
    retention: { keepDays: 0 },
    options: { appAware: false, encryption: false, compression: 0, dedup: false },
    lastStatus: null,
    lastRunAt: null,
    successRate: null,
    recentRuns: [],
    accent: "cyan",
    ...base,
    type: "file-backup",
    scopeSummary: fileBackupScopeSummary(settings),
    repositoryId: settings.repository.id ?? "",
    schedule: plainSchedule(settings.schedule),
    manual: settings.schedule ? undefined : true,
    nextRunAt: nextRun(settings.schedule, enabled),
    state: enabled ? (base.state === "running" ? "running" : "idle") : "disabled",
    lastRun: null,
    fileBackup: settings,
  };
}

/** Takes a form's input into a job's settings, as the appliance does: what a change leaves out stays. */
export function demoFileSettings(
  input: Partial<Omit<FileBackupJobInput, "name" | "description" | "enabled">>,
  world: { repositories: readonly Repository[]; agents: readonly WindowsAgent[] },
  previous?: FileBackupSettings,
): FileBackupSettings {
  const repositoryId = input.repositoryId ?? previous?.repository.id ?? null;
  const known = new Map(previous?.agents.map((agent) => [agent.id, agent]));
  return {
    agents:
      input.agentIds?.map(
        (id) =>
          known.get(id) ?? { id, name: world.agents.find((a) => a.id === id)?.hostname ?? null, lastResult: null },
      ) ??
      previous?.agents ??
      [],
    repository: { id: repositoryId, name: world.repositories.find((r) => r.id === repositoryId)?.name ?? null },
    paths: input.paths ?? previous?.paths ?? [],
    excludes: input.excludes ?? previous?.excludes ?? [],
    keep: input.keep ?? previous?.keep ?? 14,
    backupMode: input.backupMode ?? previous?.backupMode ?? "full",
    fullEveryDays: input.fullEveryDays ?? previous?.fullEveryDays ?? 0,
    schedule: input.schedule === undefined ? (previous?.schedule ?? null) : input.schedule,
  };
}

/** The settings once a run has stored a backup of every machine. */
export function demoFilesStored(settings: FileBackupSettings, at: string): FileBackupSettings {
  const stored = (index: number, last: FileBackupStored | null): FileBackupStored => {
    const type = last ? settings.backupMode : "full";
    const share = type === "full" ? 1 : 0.03;
    const bytes = Math.round((38 / (index + 1)) * GiB * share);
    return {
      at,
      name: `demo_${at.replace(/[-:]|\.\d+/g, "")}.tar`,
      type,
      sizeBytes: bytes,
      files: Math.round((184_213 / (index + 1)) * share),
      bytes,
      skipped: 0,
    };
  };
  return {
    ...settings,
    agents: settings.agents.map((agent, index) => ({ ...agent, lastResult: stored(index, agent.lastResult) })),
  };
}
