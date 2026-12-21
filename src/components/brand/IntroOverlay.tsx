// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import wordmarkOnDarkUrl from "@/assets/brand/sys-protect-wordmark-on-dark.svg";
import { useSettingsStore } from "@/store/settings";

/**
 * The brand intro, played once after a successful sign-in: the two strokes of
 * the S fly onto the stage, the shield draws itself around them and fills,
 * the wordmark surfaces, and the veil lifts onto the console. The login form is the only writer of the pending flag, so a
 * restored session or a plain reload never replays it.
 *
 * The veil is a night island: it stays #0C1013 in both themes, because the
 * wordmark is the on-dark one. Any click
 * or key skips it; reduced motion (OS or the app toggle) consumes the flag
 * without rendering a single frame.
 */
export const INTRO_FLAG = "as-intro-pending";

/* One clock. All figures in seconds. */
const STROKE_1 = 0.15; // upper stroke of the S, from the left
const STROKE_2 = 0.55; // lower stroke, from the right
const OUTLINE = 1.1; // shield draw-on
const FILL = 1.95; // shield fills, the S turns black
const WORDMARK = 2.5;
const LIFT_MS = 3600; // veil starts lifting
const GONE_MS = 4200; // unmount, no matter what

const SETTLE = [0.16, 1, 0.3, 1] as const;
const FLY = [0.2, 0.7, 0.2, 1] as const;

function consumePendingFlag(): boolean {
  try {
    if (sessionStorage.getItem(INTRO_FLAG) === null) return false;
    sessionStorage.removeItem(INTRO_FLAG);
    return true;
  } catch {
    return false;
  }
}

/* The mark's geometry, as in sys-protect-mark.svg. */
const SHIELD = "M75 0H1125A75 75 0 0 1 1200 75V600C1200 900 960 1090 600 1200C240 1090 0 900 0 600V75A75 75 0 0 1 75 0Z";
const S_UPPER = "M975 150L450 150A225 225 0 0 0 225 375L225 375A225 225 0 0 0 450 600L975 600L975 600A150 150 0 0 0 825 450L450 450A75 75 0 0 1 375 375L375 375A75 75 0 0 1 450 300L975 300Z";
const S_LOWER = "M975 675L975 675A225 225 0 0 1 750 900L225 900L225 750L750 750A75 75 0 0 0 825 675L825 675Z";
const TEAL = "#4BBDA3";
const INK = "#0C1013";

/** A stroke of the S: flies in white, turns black when the shield fills. */
function Stroke({ d, fromX, delay }: { d: string; fromX: number; delay: number }) {
  return (
    <motion.path
      d={d}
      initial={{ x: fromX, opacity: 0, fill: "#FFFFFF" }}
      animate={{ x: 0, opacity: 1, fill: INK }}
      transition={{ duration: 0.65, delay, ease: FLY, fill: { duration: 0.35, delay: FILL } }}
    />
  );
}

export function IntroOverlay() {
  const [play, setPlay] = useState(false);
  const [visible, setVisible] = useState(false);

  /* Consumed in an effect, not a state initializer: StrictMode invokes an
   * initializer twice, and the second call — the one React keeps — would find
   * the flag already eaten by the first. An effect's re-run simply finds
   * nothing and leaves the armed state alone. */
  useEffect(() => {
    if (!consumePendingFlag()) return;
    const osReduced =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (osReduced || useSettingsStore.getState().appearance.reduceMotion) return;
    setPlay(true);
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!play) return;
    const dismiss = () => setVisible(false);
    const lift = window.setTimeout(dismiss, LIFT_MS);
    // The safety net: whatever happens to the timeline, the
    // console is reachable again by this deadline.
    const gone = window.setTimeout(dismiss, GONE_MS);
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.clearTimeout(lift);
      window.clearTimeout(gone);
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismiss);
    };
  }, [play]);

  if (!play) return null;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          aria-hidden="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0C1013]"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.45, ease: "easeOut" } }}
        >
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <svg width="120" height="120" viewBox="-40 -40 1280 1280" fill="none" aria-hidden="true">
              <motion.path
                d={SHIELD}
                fill={TEAL}
                stroke={TEAL}
                strokeWidth="30"
                initial={{ pathLength: 0, fillOpacity: 0 }}
                animate={{ pathLength: 1, fillOpacity: 1 }}
                transition={{
                  pathLength: { duration: 0.9, delay: OUTLINE, ease: SETTLE },
                  fillOpacity: { duration: 0.35, delay: FILL },
                }}
              />
              <Stroke d={S_UPPER} fromX={-700} delay={STROKE_1} />
              <Stroke d={S_LOWER} fromX={700} delay={STROKE_2} />
            </svg>
            <motion.img
              src={wordmarkOnDarkUrl}
              alt=""
              className="h-auto w-64 sm:w-96"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: WORDMARK, ease: SETTLE }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
