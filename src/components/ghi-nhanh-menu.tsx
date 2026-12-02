"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, MessageSquarePlus, UserX } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { laCauThatBai, NGUONG_KHONG_PHAN_HOI } from "@/lib/khong-phan-hoi";
import { datKhongPhanHoi, demKhongPhanHoi } from "@/app/(app)/lead/[id]/the-actions";

/**
 * GHI CHÚ NHANH 1 CHẠM (clone từ CRM Phạm Mộc Trang 15/10/2026 — chủ HC: "Việc cần làm hôm nay
 * hãy hiện cho tôi nút zalo, điện thoại, ghi chú như bên crm trang mộc"). Bản gốc 09/10/2026:
 * Trước chỉ thẻ khách ĐANG GỌI (mới / đang gọi / hẹn lại) có "Ghi nhanh"; thẻ chăm sóc sau
 * bán + lịch chăm D3…D60 không có → CSKH phải mở từng khách để ghi một câu "không nghe máy".
 * Câu mẫu theo ngữ cảnh: gọi data (`goi`) hoặc chăm sau bán (`cham`). Lưu vào nhật ký khách
 * (POST /api/leads/[id]/notes — cùng chỗ "Viết ghi chú").
 */
export const MAU_GHI_NHANH: Record<"goi" | "cham", string[]> = {
  goi: [
    "Không nghe máy",
    "Thuê bao / không liên lạc được",
    "Đã gửi kết bạn Zalo",
    "Hẹn gọi lại sau",
    "Đang cân nhắc",
    "Đã tư vấn, chờ quyết định",
    "Từ chối / không có nhu cầu",
  ],
  cham: [
    "Không nghe máy",
    "Đã gửi kết bạn Zalo",
    "Đã nhắn tin Zalo, chờ phản hồi",
    "Khách dùng tốt, hài lòng",
    "Khách chưa dùng hết, hẹn gọi lại",
    "Khách muốn mua thêm",
    "Khách phản hồi chưa tốt — cần xử lý",
    "Khách chặn tin nhắn / không kết bạn",
  ],
};

export function GhiNhanhMenu({
  leadId,
  ngu = "goi",
  iconOnly,
  className,
  khongPhanHoi,
}: {
  leadId: number;
  /** Khách đã mang thẻ "Không phản hồi" chưa (02/12/2026) — có truyền thì menu có mục gắn / gỡ thẻ. */
  khongPhanHoi?: boolean;
  ngu?: "goi" | "cham";
  /** Nút tròn chỉ biểu tượng — cột nút bên phải thẻ. */
  iconOnly?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [dang, batDau] = useTransition();

  function ghi(noiDung: string) {
    batDau(async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: noiDung }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => null);
          toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa lưu được"));
          return;
        }
        toast.success(`Đã ghi: ${noiDung}`);
        router.refresh();
        // Lần chăm không thành công thứ N → nhắc gắn thẻ "Không phản hồi" (nhân viên tự quyết, máy không tự gắn).
        if (laCauThatBai(noiDung)) {
          const d = await demKhongPhanHoi(leadId).catch(() => null);
          if (d && !d.daGan && d.so >= NGUONG_KHONG_PHAN_HOI)
            toast(`Khách đã ${d.so} lần chăm không thành công`, {
              description: 'Gắn thẻ "Không phản hồi" để lọc riêng nhóm khách này?',
              duration: 12_000,
              action: { label: "Gắn thẻ", onClick: () => datThe(true) },
            });
        }
      } catch {
        toast.error("Lỗi mạng — thử lại.");
      }
    });
  }

  function datThe(bat: boolean) {
    batDau(async () => {
      const r = await datKhongPhanHoi({ leadId, bat }).catch(() => null);
      if (!r || !r.ok) return void toast.error(r?.error ?? "Chưa lưu được thẻ.");
      toast.success(bat ? 'Đã gắn thẻ "Không phản hồi"' : 'Đã gỡ thẻ "Không phản hồi"');
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={dang}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        aria-label="Ghi chú nhanh"
        title="Ghi chú nhanh (câu mẫu)"
        className={cn(
          "border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors disabled:opacity-50 pointer-coarse:h-11",
          iconOnly && "size-10 justify-center rounded-full px-0 pointer-coarse:size-12",
          className,
        )}
      >
        {dang ? <LoaderCircle className="size-3.5 animate-spin" /> : <MessageSquarePlus className={iconOnly ? "size-4" : "size-3.5"} />}
        {!iconOnly && "Ghi nhanh"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-muted-foreground text-xs">Chọn để lưu ngay</DropdownMenuLabel>
        {MAU_GHI_NHANH[ngu].map((t) => (
          <DropdownMenuItem key={t} onClick={() => ghi(t)}>
            {t}
          </DropdownMenuItem>
        ))}
        {khongPhanHoi !== undefined && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => datThe(!khongPhanHoi)} className={khongPhanHoi ? "" : "text-red-600"}>
              <UserX className="size-4" aria-hidden />
              {khongPhanHoi ? 'Gỡ thẻ "Không phản hồi"' : 'Gắn thẻ "Không phản hồi"'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
