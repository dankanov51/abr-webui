// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

/* The backup mode of a job, chosen the same way for VMs and for a Windows
 * machine's files: what each run after the first full backup backs up. */
import { useTranslation } from "react-i18next";
import { AlertTriangle, DatabaseBackup, DatabaseDashed, Layers } from "@/lib/icons";
import type { BackupMode } from "@/types";
import { PresetChip } from "./FormBits";

const MODES = [
  { mode: "full", icon: DatabaseBackup },
  { mode: "incremental", icon: DatabaseDashed },
  { mode: "differential", icon: Layers },
] as const;

export function BackupModePicker({
  value,
  onChange,
  note,
  warning,
}: {
  value: BackupMode;
  onChange: (mode: BackupMode) => void;
  /** What the chosen mode means for this kind of job. */
  note: string;
  /** What to watch out for with the settings as they are. */
  warning?: string | null;
}) {
  const { t } = useTranslation("jobs");
  return (
    <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label={t("backupMode.title")}>
        {MODES.map(({ mode, icon }) => (
          <PresetChip
            key={mode}
            icon={icon}
            label={t(`runType.${mode}`)}
            sub={t(`backupMode.sub.${mode}`)}
            active={value === mode}
            onClick={() => onChange(mode)}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
      {warning && (
        <p className="flex items-start gap-1.5 text-xs text-warning-text" data-testid="backup-mode-warning">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
          {warning}
        </p>
      )}
    </>
  );
}
