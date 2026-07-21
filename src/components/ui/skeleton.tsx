import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("hc-shimmer bg-muted/70 rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
