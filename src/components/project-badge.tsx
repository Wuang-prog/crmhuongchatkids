import { identitySolid, identityTintStyle } from "@/lib/identity-colors";
import { cn } from "@/lib/utils";

/** Chấm tròn màu định danh project (seed = slug để ổn định theo job). */
export function ProjectDot({
  seed,
  className,
}: {
  seed: string;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: identitySolid(seed) }}
      aria-hidden
    />
  );
}

/** Tag project: chấm màu + tên, nền tint cùng màu (AA). Dùng khi xem nhiều job. */
export function ProjectTag({
  name,
  seed,
  className,
}: {
  name: string;
  seed: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      style={identityTintStyle(seed)}
    >
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: identitySolid(seed) }}
        aria-hidden
      />
      {name}
    </span>
  );
}
