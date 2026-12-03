/** Derived from Shadcn UI Kit item indicator1 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  type Transition,
} from "motion/react";

import { cn } from "@/lib/utils";

type IndicatorShape = "rect" | "circle";
type IndicatorPosition =
  | "top-right"
  | "top-left"
  | "bottom-right"
  | "bottom-left"
  | "top"
  | "bottom";
type IndicatorTone =
  | "default"
  | "secondary"
  | "destructive"
  | "success"
  | "warning"
  | "info";
type IndicatorSize = "sm" | "default" | "lg";
type IndicatorEffect = "none" | "pulse" | "ping" | "bounce" | "shake" | "spin";
type IndicatorCountAnimation = "blur" | "roll";

const spring: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 30,
  mass: 0.8,
};

const positionClasses: Record<IndicatorPosition, string> = {
  "top-right":
    "top-0 right-0 translate-x-1/2 -translate-y-1/2 group-data-[shape=circle]/indicator:top-[14.6%] group-data-[shape=circle]/indicator:right-[14.6%]",
  "top-left":
    "top-0 left-0 -translate-x-1/2 -translate-y-1/2 group-data-[shape=circle]/indicator:top-[14.6%] group-data-[shape=circle]/indicator:left-[14.6%]",
  "bottom-right":
    "right-0 bottom-0 translate-x-1/2 translate-y-1/2 group-data-[shape=circle]/indicator:right-[14.6%] group-data-[shape=circle]/indicator:bottom-[14.6%]",
  "bottom-left":
    "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 group-data-[shape=circle]/indicator:bottom-[14.6%] group-data-[shape=circle]/indicator:left-[14.6%]",
  top: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
  bottom: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
};

const toneClasses: Record<
  IndicatorTone,
  { badge: string; halo: string; ring: string }
> = {
  default: {
    badge: "bg-primary text-primary-foreground",
    halo: "bg-primary",
    ring: "border-primary",
  },
  secondary: {
    badge: "bg-muted-foreground text-background",
    halo: "bg-muted-foreground",
    ring: "border-muted-foreground",
  },
  destructive: {
    badge: "bg-destructive text-destructive-foreground",
    halo: "bg-destructive",
    ring: "border-destructive",
  },
  success: {
    badge: "bg-success text-foreground",
    halo: "bg-success",
    ring: "border-success",
  },
  warning: {
    badge: "bg-warning text-foreground",
    halo: "bg-warning",
    ring: "border-warning",
  },
  info: {
    badge: "bg-info text-primary-foreground",
    halo: "bg-info",
    ring: "border-info",
  },
};

const sizeClasses: Record<IndicatorSize, { pill: string; dot: string }> = {
  sm: {
    pill: "h-4 min-w-4 px-1 text-[0.625rem] [&_svg]:size-2",
    dot: "size-2",
  },
  default: {
    pill: "h-5 min-w-5 px-1 text-xs [&_svg]:size-3",
    dot: "size-2.5",
  },
  lg: {
    pill: "h-6 min-w-6 px-1 text-sm [&_svg]:size-3.5",
    dot: "size-3",
  },
};

function Indicator({
  shape = "rect",
  className,
  ...props
}: React.ComponentProps<"span"> & { shape?: IndicatorShape }) {
  return (
    <span
      data-slot="indicator"
      data-shape={shape}
      className={cn(
        "group/indicator relative inline-flex w-fit shrink-0 align-middle",
        className,
      )}
      {...props}
    />
  );
}

function formatCount(count: number, max: number) {
  return count > max ? `${max}+` : String(count);
}

function RollingCount({ value, count }: { value: string; count: number }) {
  const [previous, setPrevious] = React.useState(count);
  const [direction, setDirection] = React.useState(1);
  if (count !== previous) {
    setDirection(count >= previous ? 1 : -1);
    setPrevious(count);
  }

  const chars = value.split("");

  return (
    <span className="inline-flex overflow-hidden">
      {chars.map((char, index) => (
        <span
          key={chars.length - index}
          className="relative inline-flex overflow-hidden"
        >
          <AnimatePresence initial={false} mode="popLayout" custom={direction}>
            <motion.span
              key={char}
              custom={direction}
              variants={{
                enter: (d: number) => ({ y: `${d * 100}%`, opacity: 0 }),
                center: { y: "0%", opacity: 1 },
                exit: (d: number) => ({ y: `${d * -100}%`, opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ ...spring, delay: (chars.length - 1 - index) * 0.04 }}
              className="inline-block"
            >
              {char}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

function IndicatorHalo({
  effect,
  tone,
}: {
  effect: IndicatorEffect;
  tone: IndicatorTone;
}) {
  if (effect === "pulse") {
    return (
      <span
        aria-hidden
        data-slot="indicator-halo"
        className={cn(
          "absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping",
          toneClasses[tone].halo,
        )}
      />
    );
  }

  if (effect === "ping") {
    return (
      <>
        {["[animation-delay:0ms]", "[animation-delay:500ms]", "[animation-delay:1000ms]"].map(
          (delay) => (
            <span
              key={delay}
              aria-hidden
              data-slot="indicator-halo"
              className={cn(
                "absolute inset-0 rounded-full border-2 opacity-80 motion-safe:animate-[ping_1.5s_cubic-bezier(0,0,0.2,1)_infinite]",
                toneClasses[tone].ring,
                delay,
              )}
            />
          ),
        )}
      </>
    );
  }

  if (effect === "spin") {
    return (
      <span
        aria-hidden
        data-slot="indicator-halo"
        className={cn(
          "absolute -inset-1 rounded-full border-2 motion-safe:animate-spin",
          toneClasses[tone].ring,
          "border-b-transparent border-l-transparent",
        )}
      />
    );
  }

  return null;
}

const effectMotion: Partial<
  Record<IndicatorEffect, React.ComponentProps<typeof motion.span>>
> = {
  bounce: {
    animate: {
      y: [0, -7, 0, 0],
      scaleX: [1, 0.92, 1.12, 1],
      scaleY: [1, 1.1, 0.86, 1],
    },
    transition: {
      duration: 0.9,
      times: [0, 0.35, 0.65, 1],
      ease: "easeInOut",
      repeat: Infinity,
      repeatDelay: 0.6,
    },
  },
  shake: {
    animate: { rotate: [0, -18, 16, -12, 8, -4, 0] },
    transition: {
      duration: 0.7,
      ease: "easeInOut",
      repeat: Infinity,
      repeatDelay: 1.8,
    },
  },
};

type IndicatorBadgeProps = Omit<
  React.ComponentProps<"span">,
  "children" | "color"
> & {
  count?: number;
  max?: number;
  dot?: boolean;
  showZero?: boolean;
  show?: boolean;
  position?: IndicatorPosition;
  tone?: IndicatorTone;
  size?: IndicatorSize;
  effect?: IndicatorEffect;
  countAnimation?: IndicatorCountAnimation;
  label?: string;
  contentKey?: string | number;
  badgeClassName?: string;
  children?: React.ReactNode;
};

function IndicatorBadge({
  count,
  max = 99,
  dot = false,
  showZero = false,
  show = true,
  position = "top-right",
  tone = "destructive",
  size = "default",
  effect = "none",
  countAnimation = "blur",
  label,
  contentKey: contentKeyProp,
  className,
  badgeClassName,
  children,
  ...props
}: IndicatorBadgeProps) {
  const hasContent = children != null && children !== false;
  const hasCount = typeof count === "number";
  const isDot = dot || (!hasContent && !hasCount);
  const visible =
    show && (dot || hasContent || !hasCount || count > 0 || showZero);
  const display = hasCount ? formatCount(count, max) : "";
  const contentKey = isDot
    ? "dot"
    : hasContent
      ? `content-${contentKeyProp ?? ""}`
      : display;

  return (
    <MotionConfig reducedMotion="user">
      <span
        data-slot="indicator-badge"
        data-position={position}
        data-tone={tone}
        data-size={size}
        data-variant={isDot ? "dot" : "pill"}
        className={cn(
          "pointer-events-none absolute z-10 flex",
          positionClasses[position],
          className,
        )}
        {...props}
      >
        {label ? <span className="sr-only">{label}</span> : null}
        <AnimatePresence initial={false}>
          {visible ? (
            <motion.span
              key="badge"
              aria-hidden={label ? true : undefined}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={spring}
              className="relative flex"
            >
              <motion.span
                className="relative flex"
                {...effectMotion[effect]}
              >
                <IndicatorHalo effect={effect} tone={tone} />
                <motion.span
                  layout
                  transition={spring}
                  style={{ borderRadius: 9999 }}
                  data-slot="indicator-capsule"
                  className={cn(
                    "relative inline-flex items-center justify-center overflow-hidden leading-none font-semibold whitespace-nowrap tabular-nums ring-2 ring-background transition-colors duration-300 select-none",
                    toneClasses[tone].badge,
                    isDot ? sizeClasses[size].dot : sizeClasses[size].pill,
                    badgeClassName,
                  )}
                >
                  {isDot ? null : countAnimation === "roll" &&
                    hasCount &&
                    !hasContent ? (
                    <motion.span layout="position" className="inline-flex">
                      <RollingCount value={display} count={count} />
                    </motion.span>
                  ) : (
                    <AnimatePresence initial={false} mode="popLayout">
                      <motion.span
                        key={contentKey}
                        layout="position"
                        initial={{ opacity: 0, scale: 0.5, filter: "blur(4px)" }}
                        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                        exit={{ opacity: 0, scale: 0.5, filter: "blur(4px)" }}
                        transition={spring}
                        className="inline-flex items-center justify-center gap-0.5"
                      >
                        {hasContent ? children : display}
                      </motion.span>
                    </AnimatePresence>
                  )}
                </motion.span>
              </motion.span>
            </motion.span>
          ) : null}
        </AnimatePresence>
      </span>
    </MotionConfig>
  );
}

export {
  Indicator,
  IndicatorBadge,
  type IndicatorBadgeProps,
  type IndicatorCountAnimation,
  type IndicatorEffect,
  type IndicatorPosition,
  type IndicatorShape,
  type IndicatorSize,
  type IndicatorTone,
};
