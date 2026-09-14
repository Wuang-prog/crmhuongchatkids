"use client";

import { cn } from "@/lib/utils";

/**
 * SĐT — field quan trọng nhất với telesale (bấm gọi ngay). Dùng CHUNG mọi nơi để
 * SĐT hiển thị NHẤT QUÁN: luôn mono + tabular-nums (số thẳng cột), tracking gọn.
 *
 * variant:
 *  - "chip" (mặc định): tint primary nhẹ = tín hiệu "actionable" — card kanban / card
 *    lead mobile / màn "Của tôi".
 *  - "plain": không nền, hợp bảng dày (leads desktop / đối soát / bán hàng) — vẫn mono +
 *    tabular-nums để cột số thẳng hàng.
 *  - "muted": nhỏ, mờ — ngữ cảnh phụ (dialog xác nhận xóa, danh sách chăm sóc phụ).
 *
 * BẤM GỌI + GHI NHẬN (23/08/2026) — truyền `leadId` thì ô số thành liên kết gọi và
 * tự ghi một hoạt động "gọi".
 *
 * Vì sao phải thêm: đo trên CSDL thật chỉ có 5 cuộc gọi được ghi trong hơn một tháng.
 * Không phải đội không gọi — mà ô số điện thoại xưa nay chỉ là CHỮ, xuất hiện ở 16
 * màn hình, trong khi nút "Gọi" có ghi nhận chỉ nằm ở 6 chỗ. Nhân viên đọc số rồi
 * bấm máy, hệ thống không thấy gì. Không sửa chỗ này thì mọi báo cáo cuộc gọi đều
 * dựng trên số rỗng.
 *
 * Không truyền `leadId` (dialog xác nhận xóa, ngữ cảnh phụ) thì giữ nguyên là chữ.
 */
export function PhoneChip({
  phone,
  variant = "chip",
  className,
  leadId,
}: {
  phone: string;
  variant?: "chip" | "plain" | "muted";
  className?: string;
  /** Có thì bấm gọi được và ghi nhận cuộc gọi cho đúng khách này. */
  leadId?: number;
}) {
  const base = "font-mono tabular-nums tracking-tight";
  const kieu =
    variant === "plain"
      ? cn(base, "text-foreground text-sm font-medium", className)
      : variant === "muted"
        ? cn(base, "text-muted-foreground text-xs", className)
        : cn(
            base,
            "bg-primary/8 text-primary inline-flex w-fit items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
            className,
          );

  if (leadId == null) return <span className={kieu}>{phone}</span>;

  // ⚠️ TUYỆT ĐỐI KHÔNG truyền `leadId` khi ô số nằm BÊN TRONG một <Link>/<a> khác.
  // HTML cấm <a> lồng <a>: trình duyệt tự ĐÓNG thẻ <a> ngoài ngay tại đây, nên MỌI thứ
  // nằm sau ô số trong thẻ đó (tiền chốt, ngày giao, ghi chú…) mất luôn khả năng bấm,
  // kèm lỗi hydration. Đã dính ở 4 màn (my/care-tab, search, leads-table, resale) —
  // sửa 03/09/2026 bằng cách bỏ leadId; việc quay số giao cho <CallButton> đặt NGOÀI thẻ.
  // Không truyền leadId → về <span>, lồng thoải mái.
  return (
    <a
      href={`tel:${phone}`}
      // Chặn nổi bọt cho trường hợp bọc ngoài là <label>/onClick (KHÔNG phải thẻ <a>).
      onClick={(e) => {
        e.stopPropagation();
        fetch(`/api/leads/${leadId}/call`, { method: "POST" }).catch(() => {});
      }}
      className={cn(kieu, "hover:underline focus-visible:underline")}
      aria-label={`Gọi ${phone}`}
      title={`Gọi ${phone}`}
    >
      {phone}
    </a>
  );
}
