"use client";

import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * NÚT "MỞ MESSENGER" (03/12/2026 — chủ chọn cách 2). Messenger KHÔNG mở thẳng được hội thoại
 * page theo PSID (mã khách theo page), nên nút: chép TÊN khách → mở app Messenger (điện thoại)
 * hoặc facebook.com/messages (máy tính) → nhân viên chuyển sang tài khoản page, dán tên để tìm.
 * Muốn vào đúng khách một chạm thì dùng nút "Mở trên Facebook" (Hộp thư Business).
 */
const WEB_MESSENGER = "https://www.facebook.com/messages/";

function chepTen(ten: string) {
  // Bắt đầu chép NGAY trong cú bấm (iPhone đòi), không chờ xong mới mở app.
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(ten).catch(() => chepCu(ten));
  } else chepCu(ten);
}

function chepCu(ten: string) {
  const t = document.createElement("textarea");
  t.value = ten;
  document.body.appendChild(t);
  t.select();
  document.execCommand("copy");
  t.remove();
}

export function NutMessenger({
  ten,
  page,
  gon = false,
  className,
}: {
  ten: string;
  page?: string | null;
  /** Đầu khung chat: điện thoại chỉ hiện biểu tượng. */
  gon?: boolean;
  className?: string;
}) {
  function bam() {
    chepTen(ten);
    const huongDan = `Đã chép tên “${ten}”. Trong Messenger chuyển sang tài khoản page${page ? ` ${page}` : ""}, dán tên vào ô tìm kiếm.`;
    const dienThoai = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!dienThoai) {
      window.open(WEB_MESSENGER, "_blank", "noopener,noreferrer");
      toast.success(huongDan, { duration: 8000 });
      return;
    }
    toast.success(huongDan, { duration: 8000 });
    // Máy chưa cài Messenger thì vẫn ở lại CRM → mời mở bản web.
    const hen = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        toast("Không mở được app Messenger?", {
          duration: 10000,
          action: {
            label: "Mở bản web",
            onClick: () =>
              window.open(WEB_MESSENGER, "_blank", "noopener,noreferrer"),
          },
        });
      }
    }, 1800);
    document.addEventListener(
      "visibilitychange",
      () => window.clearTimeout(hen),
      { once: true },
    );
    window.location.href = "fb-messenger://";
  }

  return (
    <button
      type="button"
      onClick={bam}
      aria-label="Mở Messenger"
      title="Chép tên khách rồi mở Messenger — chuyển sang tài khoản page và dán tên để tìm khách"
      className={cn(
        "text-primary hover:bg-accent inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium",
        className,
      )}
    >
      <MessageCircle className="size-3.5" aria-hidden />
      <span className={gon ? "max-md:hidden" : undefined}>Messenger</span>
    </button>
  );
}
