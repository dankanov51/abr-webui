// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/**
 * What a run actually did, as one label.
 *
 * "Full", "Synthetic full" and "Incremental" used to be spelled out at each
 * place that showed them — the Activity feed's detail panel, a job's run
 * history, the Overview's last-run footer — and they disagreed: the footer
 * ignored `synthetic` and called a merge a "Full backup" while the history row
 * beside it called the same run a "Synthetic full". One function, one set of
 * strings, so the same run cannot be named two things on two screens.
 */

import i18n from "@/i18n";
import type { Session } from "@/types";
import { replicationModeLabel } from "@/lib/replication";

/**
 * Does this run produce a restore point at all?
 *
 * A restore, a verification and a deletion carry `backupType: "full"` simply
 * because the appliance has no backup type to report for them, so anything
 * that prints the type has to ask this first — otherwise a deletion reads as a
 * full backup, which is exactly the wrong thing to tell someone about a run
 * that removed their data.
 */
export function producesBackup(session: Session): boolean {
  return session.type === "backup" || session.type === "backup-copy";
}

/** The name of a backup's type: "Full" / "Incremental" / "Differential". A
 *  differential is typed incremental and flagged, on runs and points alike. */
export function backupKindLabel(backup: { type: "full" | "incremental"; differential?: boolean }): string {
  if (backup.type === "full") return i18n.t("jobs:runType.full");
  return i18n.t(backup.differential ? "jobs:runType.differential" : "jobs:runType.incremental");
}

/** "Full" / "Synthetic full" / "Incremental" / "Differential", or null for a run that writes no
 *  restore point (see `producesBackup`). A replication run writes none either;
 *  what it did to the replica stands in its place ("Created", "Updated"…),
 *  once the run has ended and the appliance says. */
export function backupTypeLabel(session: Session): string | null {
  if (session.type === "replication") return replicationModeLabel(session);
  // A file backup says what it was once it has ended.
  if (!producesBackup(session) && (session.type !== "file-backup" || session.typeUnknown)) return null;
  // A copy that reports no type found nothing new and copied nothing.
  if (session.type === "backup-copy" && session.typeUnknown) return i18n.t("jobs:runType.nothingCopied");
  if (session.synthetic) return i18n.t("jobs:runType.syntheticFull");
  return backupKindLabel({ type: session.backupType, differential: session.differential });
}
