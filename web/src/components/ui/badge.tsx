import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums",
  {
    variants: {
      variant: {
        default:
          "border-primary/25 bg-surface-active text-[#5F36F5] dark:text-[#C4B2FF]",
        live:
          "border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
        secondary: "border-border bg-muted text-muted-foreground",
        outline: "border-border bg-card text-foreground",
        warning:
          "border-amber-500/25 bg-amber-500/12 text-amber-700 dark:text-amber-300",
        destructive:
          "border-rose-500/25 bg-rose-500/12 text-rose-600 dark:text-rose-400",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
