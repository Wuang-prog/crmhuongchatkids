import { cn } from "@/lib/utils";

/**
 * NÚT MỞ CUỘC TRÒ CHUYỆN FACEBOOK CỦA KHÁCH (06/12/2026). `daNoi` = CRM đã có hội thoại Facebook nối hồ sơ cùng SĐT
 * → mở thẳng. Chưa nối → nút mờ "FB?": bấm thì máy chủ dò SĐT trong tin khách đã nhắn page (vài giây), không thấy
 * thì báo. Meta không cho tra người theo SĐT — xem lib/khach-facebook.ts.
 */
export function NutFacebookKhach({ leadId, daNoi }: { leadId: number; daNoi: boolean }) {
  return (
    <a
      href={`/api/khach-theo-sp/mo-facebook?lead=${leadId}`}
      target="_blank"
      rel="noreferrer"
      title={daNoi ? "Mở đúng cuộc trò chuyện Facebook của khách" : "Dò số này trong tin nhắn Facebook (vài giây) — khách có thể chưa từng nhắn page"}
      aria-label={daNoi ? "Mở cuộc trò chuyện Facebook của khách" : "Dò cuộc trò chuyện Facebook theo số điện thoại"}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tracking-tight transition-colors pointer-coarse:size-11",
        daNoi
          ? "border-blue-500/40 bg-blue-500/15 text-blue-600 hover:bg-blue-500/25 dark:text-blue-400"
          : "border-border text-muted-foreground hover:bg-muted border-dashed",
      )}
    >
      {daNoi ? "FB" : "FB?"}
    </a>
  );
}
