// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import { cn } from "@/lib/utils";
import lockupOnDarkUrl from "@/assets/brand/sys-protect-lockup-on-dark.svg";
import lockupOnLightUrl from "@/assets/brand/sys-protect-lockup-on-light.svg";
import markUrl from "@/assets/brand/sys-protect-mark.svg";

/** SYS-PROTECT mark: the black S on the teal shield, the same in both themes. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      aria-hidden="true"
    >
      <img src={markUrl} alt="" className="block h-full w-full object-contain" />
    </span>
  );
}

/**
 * Theme-paired SYS-PROTECT lockup: the mark beside the name on two lines. The
 * one-line wordmark is about 16 times as wide as it is high, too wide for the
 * places the console shows its logo in.
 */
export function Logo({
  collapsed,
  size = "md",
  className,
}: {
  collapsed?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  if (collapsed) return <LogoMark className={className} />;

  const heightClass = size === "lg" ? "h-11" : "h-[34px]";

  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center", className)}>
      <img
        src={lockupOnLightUrl}
        alt="SYS-PROTECT — Backup & Replication"
        className={cn("block w-auto object-contain dark:hidden", heightClass)}
      />
      <img
        src={lockupOnDarkUrl}
        alt="SYS-PROTECT — Backup & Replication"
        className={cn("hidden w-auto object-contain dark:block", heightClass)}
      />
    </span>
  );
}
