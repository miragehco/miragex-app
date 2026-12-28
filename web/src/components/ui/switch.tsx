import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    ref={ref}
    className={cn(
      "group/switch peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-[#D4DAEE] transition-[background-color,box-shadow,transform] duration-200 ease-[var(--ease-spring-snappy)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:bg-[#734BFF] data-[state=checked]:shadow-[0_4px_12px_rgba(115,75,255,0.34)] dark:bg-[#2E3858]",
      className
    )}
    {...props}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-[transform,width] duration-300 ease-[var(--ease-spring-jelly)] data-[state=unchecked]:translate-x-0.5 data-[state=checked]:translate-x-[17px] group-active/switch:w-5 data-[state=checked]:group-active/switch:translate-x-[13px]"
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = "Switch";
