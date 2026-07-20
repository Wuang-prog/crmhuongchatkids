"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { resendPurchaseCapi } from "@/app/(app)/projects/ad-actions";

export function CapiStatus({
  leadId,
  sent,
  eventId,
  at,
  isAdmin,
}: {
  leadId: number;
  sent: boolean;
  eventId: string | null;
  at: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function resend() {
    startTransition(async () => {
      const res = await resendPurchaseCapi({ leadId });
      if (res.ok) toast.success("Đã gửi Purchase CAPI");
      else toast.error(res.error);
      router.refresh();
    });
  }

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {sent ? (
        <span className="text-status-chot flex items-center gap-1">
          <CircleCheck className="size-3.5" aria-hidden />
          Purchase CAPI đã gửi
          {eventId && <span className="font-mono">· {eventId}</span>}
          {at && <span>· {formatDateTime(at)}</span>}
        </span>
      ) : (
        <>
          <span>Purchase CAPI chưa gửi</span>
          {isAdmin && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7"
              onClick={resend}
              disabled={pending}
            >
              {pending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              Gửi lại CAPI
            </Button>
          )}
        </>
      )}
    </div>
  );
}
