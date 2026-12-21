// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/**
 * One row of the Inventory list: a machine, whatever source it comes from.
 *
 * A virtual machine comes from a platform (vSphere, Hyper-V, Proxmox VE); a
 * Windows client or server comes from its backup agent. Both are backed up,
 * so both are listed together, with the same columns: the column that differs
 * by source (the host of a VM, the agent of a Windows machine) is "Location".
 */
import type { BackupJob, ProtectionStatus, VM, WindowsAgent } from "@/types";
// Relative, so `npm test` (plain Node) can load this module.
import { vmSizeGB } from "../../lib/vmSize.ts";

/** The environment filter's value for the machines that came from an agent. */
export const AGENT_SOURCE = "agent:windows";

const GiB = 1024 ** 3;

export interface MachineRow {
  /** Unique per row: one VM can be listed by two environments. */
  key: string;
  kind: "vm" | "agent";
  id: string;
  name: string;
  /** The line under the name: source and address. */
  detail: string;
  location: string;
  sizeGB: number;
  backupSizeGB: number;
  protection: ProtectionStatus;
  protectionNote?: string;
  lastBackupAt: string | null;
  /** Null where the source does not count restore points. */
  points: number | null;
  osFamily: VM["osFamily"];
  osLabel: string;
  /** A VM that is powered on, an agent that reports. */
  running: boolean;
  /** For the environment filter: a VM's environment, or AGENT_SOURCE. */
  sourceId: string;
  vm?: VM;
  agent?: WindowsAgent;
  /** An agent's backup job, the one with the newest backup. */
  job?: BackupJob;
}

export function vmRow(
  vm: VM,
  envName: string,
  hostName: string,
  backupSizeGB: number,
): MachineRow {
  return {
    key: `${vm.environmentId}:${vm.id}`,
    kind: "vm",
    id: vm.id,
    name: vm.name,
    detail: [envName, vm.ipAddress].filter(Boolean).join(" · "),
    location: hostName,
    sizeGB: vmSizeGB(vm),
    backupSizeGB,
    protection: vm.protection,
    protectionNote: vm.protectionNote,
    lastBackupAt: vm.lastBackupAt,
    points: vm.restorePointCount,
    osFamily: vm.osFamily,
    osLabel: vm.guestOs,
    running: vm.powerState === "running",
    sourceId: vm.environmentId,
    vm,
  };
}

export interface AgentLabels {
  source: string;
  location: string;
  noJob: string;
  noBackupYet: string;
  lastFailed: string;
}

/** The file-backup jobs of an agent's machine. */
export function jobsOfAgent(agent: WindowsAgent, jobs: readonly BackupJob[]): BackupJob[] {
  return jobs.filter((j) => j.type === "file-backup" && j.fileBackup?.agent.id === agent.id);
}

function resultTime(job: BackupJob): number {
  const at = job.fileBackup?.lastResult?.at;
  const time = at ? new Date(at).getTime() : NaN;
  return Number.isNaN(time) ? 0 : time;
}

export function agentRow(
  agent: WindowsAgent,
  jobs: readonly BackupJob[],
  labels: AgentLabels,
): MachineRow {
  const own = jobsOfAgent(agent, jobs);
  // The job with the newest stored backup speaks for the machine; before the
  // first backup, the first job.
  const job = [...own].sort((a, b) => resultTime(b) - resultTime(a))[0];
  const last = job?.fileBackup?.lastResult ?? null;

  let protection: ProtectionStatus = "unprotected";
  let protectionNote: string | undefined = labels.noJob;
  if (job) {
    if (!last?.at) {
      protection = "warning";
      protectionNote = labels.noBackupYet;
    } else if (job.lastStatus === "failed") {
      protection = "warning";
      protectionNote = labels.lastFailed;
    } else {
      protection = "protected";
      protectionNote = undefined;
    }
  }

  const usedBytes = agent.volumes.reduce(
    (sum, v) => sum + Math.max(0, (v.sizeBytes ?? 0) - (v.freeBytes ?? 0)),
    0,
  );
  const backupBytes = own.reduce((sum, j) => sum + (j.fileBackup?.lastResult?.sizeBytes ?? 0), 0);

  return {
    key: `agent:${agent.id}`,
    kind: "agent",
    id: agent.id,
    name: agent.hostname,
    detail: [labels.source, agent.address].filter(Boolean).join(" · "),
    location: labels.location,
    sizeGB: usedBytes / GiB,
    backupSizeGB: backupBytes / GiB,
    protection,
    protectionNote,
    lastBackupAt: last?.at ?? null,
    points: null,
    osFamily: "windows",
    osLabel: [agent.osName, agent.osVersion].filter(Boolean).join(" "),
    running: agent.status === "online",
    sourceId: AGENT_SOURCE,
    agent,
    job,
  };
}

/** Where a click on the row goes. */
export function rowLink(row: MachineRow): string {
  if (row.kind === "vm") return `/inventory/${row.id}`;
  return row.job ? `/jobs/${row.job.id}` : `/jobs/new/file-backup?agent=${encodeURIComponent(row.id)}`;
}
