// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import type { AgentRegistrationToken, WindowsAgent } from "@/types";

const GiB = 1024 ** 3;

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
      agentVersion: "1.0.0",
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
      agentVersion: "1.0.0",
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
