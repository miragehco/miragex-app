import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "pressable inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-br from-[#885DFF] to-[#6B42FA] text-white font-semibold shadow-[0_8px_18px_rgba(115,75,255,0.28)] hover:brightness-105",
        primary:
          "bg-surface-active text-[#6B42FA] dark:text-[#C4B2FF] font-semibold hover:brightness-95 dark:hover:brightness-115",
        secondary:
          "bg-muted text-foreground hover:bg-secondary",
        outline:
          "border border-border bg-card text-foreground shadow-2xs hover:border-primary/40 hover:bg-surface-hover",
        ghost:
          "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
        destructive:
          "bg-rose-500/12 text-rose-600 dark:text-rose-400 font-medium hover:bg-rose-500/20",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-xl px-3 text-xs",
        lg: "h-10 rounded-xl px-5",
        icon: "size-8 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "outline",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
