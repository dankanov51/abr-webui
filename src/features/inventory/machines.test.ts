// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/* The Inventory's rows for Windows clients and servers (machines.ts). Run with
 * `npm test`. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { BackupJob, WindowsAgent } from "@/types";
import { AGENT_SOURCE, agentRow, rowLink } from "./machines.ts";

const labels = {
  source: "Windows Client / Server",
  location: "Backup agent",
  noJob: "no job",
  noBackupYet: "no backup yet",
  lastFailed: "last failed",
};

const GiB = 1024 ** 3;

const agent: WindowsAgent = {
  id: "agt-1",
  hostname: "PC-01",
  domain: "",
  osName: "Windows 11 Pro",
  osVersion: "10.0.22631",
  osKind: "client",
  agentVersion: "1.1.0",
  followsCertificate: true,
  address: "192.168.1.20",
  volumes: [
    { mountPoint: "C:\\", label: "", fileSystem: "NTFS", sizeBytes: 100 * GiB, freeBytes: 60 * GiB },
    { mountPoint: "D:\\", label: "", fileSystem: "NTFS", sizeBytes: null, freeBytes: null },
  ],
  registeredAt: null,
  lastSeenAt: null,
  status: "online",
};

function fileJob(id: string, at: string | null, lastStatus: BackupJob["lastStatus"], agentId = agent.id): BackupJob {
  return {
    id,
    type: "file-backup",
    lastStatus,
    fileBackup: {
      agents: [
        {
          id: agentId,
          name: null,
          lastResult: at ? { at, name: "x.tar", sizeBytes: 2 * GiB, files: 1, bytes: 1, skipped: 0 } : null,
        },
      ],
      repository: { id: null, name: null },
      paths: [],
      excludes: [],
      keep: 14,
      schedule: null,
    },
  } as unknown as BackupJob;
}

describe("agentRow", () => {
  test("a machine without a backup job is unprotected and links to a new one", () => {
    const row = agentRow(agent, [fileJob("other", null, null, "agt-2")], labels);
    assert.equal(row.protection, "unprotected");
    assert.equal(row.protectionNote, "no job");
    assert.equal(row.sourceId, AGENT_SOURCE);
    assert.equal(row.osFamily, "windows");
    assert.equal(row.running, true);
    assert.equal(row.sizeGB, 40);
    assert.equal(row.points, null);
    assert.equal(rowLink(row), "/jobs/new/file-backup?agent=agt-1");
  });

  test("a job without a stored backup is a warning", () => {
    const row = agentRow(agent, [fileJob("j1", null, null)], labels);
    assert.equal(row.protection, "warning");
    assert.equal(row.protectionNote, "no backup yet");
    assert.equal(rowLink(row), "/jobs/j1");
  });

  test("the job with the newest backup speaks for the machine", () => {
    const row = agentRow(
      { ...agent, status: "offline" },
      [fileJob("old", "2026-12-01T22:00:00Z", "failed"), fileJob("new", "2026-12-20T22:00:00Z", "success")],
      labels,
    );
    assert.equal(row.protection, "protected");
    assert.equal(row.lastBackupAt, "2026-12-20T22:00:00Z");
    assert.equal(row.backupSizeGB, 4);
    assert.equal(row.running, false);
    assert.equal(rowLink(row), "/jobs/new");
  });

  test("a failed latest run is a warning", () => {
    const row = agentRow(agent, [fileJob("j1", "2026-12-20T22:00:00Z", "failed")], labels);
    assert.equal(row.protection, "warning");
    assert.equal(row.protectionNote, "last failed");
  });

  test("in a group, a machine has its own last backup and its own outcome", () => {
    const base = fileJob("group", "2026-12-20T22:00:00Z", "failed");
    const group = {
      ...base,
      type: "backup",
      fileBackup: {
        ...base.fileBackup,
        agents: [...base.fileBackup!.agents, { id: "agt-2", name: "PC-02", lastResult: null }],
      },
      lastRun: { vms: [{ vmId: "agt-2", vmName: "PC-02", result: "failed", sessionIds: [] }] },
    } as unknown as BackupJob;
    assert.equal(agentRow(agent, [group], labels).protection, "protected");
    const second = agentRow({ ...agent, id: "agt-2", hostname: "PC-02" }, [group], labels);
    assert.equal(second.lastBackupAt, null);
    assert.equal(second.protectionNote, "no backup yet");
    assert.equal(rowLink(second), "/jobs/group");
  });
});
