import type { Transition } from "motion/react";

/**
 * Calibrated Q-bounce (jelly-spring) physics tokens for Mirage-X Desk.
 * Interruptible hardware-accelerated springs tuned for crisp responsiveness (<350ms settle).
 */
export const SPRING_JELLY: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 22,
  mass: 0.85,
};

export const SPRING_PILL_SNAPPY: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 26,
  mass: 0.78,
};

export const SPRING_POP: Transition = {
  type: "spring",
  stiffness: 430,
  damping: 20,
  mass: 0.78,
};

export const SPRING_CARD: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 24,
  mass: 0.85,
};

export const SPRING_ICON: Transition = {
  type: "spring",
  stiffness: 500,
  damping: 18,
  mass: 0.7,
};

export function cardEnterProps(index = 0) {
  return {
    initial: { opacity: 0, y: 10, scale: 0.975 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: {
      ...SPRING_CARD,
      delay: Math.min(index * 0.035, 0.18),
    },
  };
}
