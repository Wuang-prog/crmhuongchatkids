"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/user-avatar";
import { cn } from "@/lib/utils";
import { giaoHoiThoai } from "./giao-hoi-thoai-action";

/**
 * THANH CHỌN SALE dưới khung chat (chủ 21/09/2026: "thêm phần gắn ảnh thẻ của sale",
 * làm giống hàng tên màu ở đáy Pancake).
 *
 * Trước đây giao hội thoại phải mở một ô xổ nhỏ trên đầu khung — người trả lời tin phải
 * rời tay khỏi ô nhập, tìm tên trong danh sách xổ. Nay cả đội nằm thành một hàng ngay
 * dưới ô trả lời: một cú bấm là giao, bấm lại người đang giữ là bỏ giao.
 *
 * Quyền giữ NGUYÊN như cũ (máy chủ quyết, xem giao-hoi-thoai-action): quản lý giao cho
 * bất kỳ ai; nhân viên chỉ tự nhận hoặc tự bỏ phần của mình.
 */
export function ThanhSale({
  conversationId,
  assignedTo,
  staff,
  laQuanLy,
  toiLaAi,
}: {
  conversationId: number;
  assignedTo: number | null;
  staff: { id: number; displayName: string }[];
  laQuanLy: boolean;
  toiLaAi: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Cập nhật lạc quan: bấm là đổi ngay, máy chủ trả lỗi thì trả về như cũ.
  const [dangGiu, setDangGiu] = useState<number | null>(assignedTo);

  function giao(userId: number | null) {
    const truoc = dangGiu;
    setDangGiu(userId);
    startTransition(async () => {
      const res = await giaoHoiThoai({ conversationId, userId });
      if (res.ok) {
        toast.success(res.ten ? `Đã giao cho ${res.ten}` : "Đã bỏ người phụ trách");
        router.refresh();
      } else {
        setDangGiu(truoc);
        toast.error(res.error);
      }
    });
  }

  // Nhân viên thường chỉ thao tác được với chính mình — không bày cả đội ra để bấm nhầm.
  const ds = laQuanLy ? staff : staff.filter((s) => s.id === toiLaAi);
  const nguoiKhacDangGiu =
    !laQuanLy && dangGiu != null && dangGiu !== toiLaAi
      ? (staff.find((s) => s.id === dangGiu)?.displayName ?? "người khác")
      : null;

  return (
    <div className="border-border/70 bg-muted/30 flex items-center gap-1.5 border-t px-2 py-1.5">
      <span className="text-muted-foreground shrink-0 text-[10px] font-semibold tracking-wide uppercase">
        Sale
      </span>
      {pending && (
        <LoaderCircle className="text-muted-foreground size-3.5 shrink-0 animate-spin" />
      )}
      {nguoiKhacDangGiu ? (
        <span className="text-muted-foreground text-xs">
          {nguoiKhacDangGiu} đang giữ hội thoại này
        </span>
      ) : (
        // Cuộn ngang: đội 14 người không nhét vừa một hàng trên laptop.
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {ds.map((s) => {
            const on = dangGiu === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={pending}
                onClick={() => giao(on ? null : s.id)}
                title={on ? `${s.displayName} — bấm để bỏ giao` : `Giao cho ${s.displayName}`}
                className={cn(
                  "flex shrink-0 items-center gap-1 rounded-full border py-0.5 pr-2 pl-0.5 text-[11px] font-medium transition-colors disabled:opacity-60 pointer-coarse:min-h-9",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <UserAvatar name={s.displayName} className="size-5 text-[9px]" />
                <span className="max-w-24 truncate">{s.displayName}</span>
                {on && <Check className="size-3 shrink-0" aria-hidden />}
              </button>
            );
          })}
          {ds.length === 0 && (
            <span className="text-muted-foreground text-xs">
              Job chưa có nhân sự nào.
            </span>
          )}
        </div>
      )}
      {laQuanLy && dangGiu != null && (
        <button
          type="button"
          disabled={pending}
          onClick={() => giao(null)}
          title="Bỏ người phụ trách"
          className="text-muted-foreground hover:text-foreground shrink-0 rounded-full border px-1.5 py-1 disabled:opacity-60 pointer-coarse:min-h-9"
        >
          <UserRoundX className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
