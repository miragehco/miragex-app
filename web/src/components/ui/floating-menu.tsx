import * as React from "react";
import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  size,
  FloatingPortal,
  FloatingFocusManager,
  useClick,
  useDismiss,
  useRole,
  useInteractions,
  type Placement,
} from "@floating-ui/react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_POP } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface SafeFloatingMenuProps {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  placement?: Placement;
  offsetPx?: number;
  className?: string;
  triggerClassName?: string;
}

function originFromPlacement(placement: Placement): string {
  const [side, align] = placement.split("-");
  const y = side === "top" ? "bottom" : side === "bottom" ? "top" : "center";
  const x =
    side === "left"
      ? "right"
      : side === "right"
        ? "left"
        : align === "end"
          ? "right"
          : align === "start"
            ? "left"
            : "center";
  return `${x} ${y}`;
}

export function SafeFloatingMenu({
  trigger,
  children,
  placement = "bottom-end",
  offsetPx = 6,
  className,
  triggerClassName,
}: SafeFloatingMenuProps) {
  const [open, setOpen] = React.useState(false);

  const {
    refs,
    floatingStyles,
    context,
    placement: resolvedPlacement,
  } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(offsetPx),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          Object.assign(elements.floating.style, {
            maxHeight: `${Math.max(140, availableHeight)}px`,
          });
        },
      }),
    ],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "menu" });
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);

  return (
    <>
      <div
        ref={refs.setReference}
        className={cn("inline-flex", triggerClassName)}
        {...getReferenceProps()}
      >
        {trigger}
      </div>
      <FloatingPortal>
        <AnimatePresence>
          {open && (
            <FloatingFocusManager context={context} modal={false}>
              <div
                ref={refs.setFloating}
                style={floatingStyles}
                {...getFloatingProps()}
                className="z-50 outline-none"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: -4 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    transition: SPRING_POP,
                  }}
                  exit={{
                    opacity: 0,
                    scale: 0.92,
                    y: -2,
                    transition: { duration: 0.12, ease: "easeOut" },
                  }}
                  style={{ transformOrigin: originFromPlacement(resolvedPlacement) }}
                  className={cn(
                    "min-w-56 overflow-y-auto rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-[0_18px_45px_rgba(30,36,56,0.14)]",
                    className
                  )}
                >
                  {children(() => setOpen(false))}
                </motion.div>
              </div>
            </FloatingFocusManager>
          )}
        </AnimatePresence>
      </FloatingPortal>
    </>
  );
}
