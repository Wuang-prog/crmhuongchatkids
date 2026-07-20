"use client";

import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Nút bấm-để-gọi: mở tel: và ghi activity 'goi' (fire-and-forget). */
export function CallButton({
  leadId,
  phone,
  size = "default",
  className,
}: {
  leadId: number;
  phone: string;
  size?: "default" | "lg" | "icon";
  className?: string;
}) {
  return (
    <Button asChild size={size} className={cn(className)}>
      <a
        href={`tel:${phone}`}
        onClick={() =>
          fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch(() => {})
        }
        aria-label={`Gọi ${phone}`}
      >
        <Phone />
        {size !== "icon" && "Gọi"}
      </a>
    </Button>
  );
}
