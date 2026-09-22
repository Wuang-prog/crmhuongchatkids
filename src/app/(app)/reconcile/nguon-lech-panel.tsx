import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { DonLechNguon } from "@/lib/nguon-don-lech";

/**
 * CẢNH BÁO ĐƠN BỊ ĐỔI NGUỒN TRÊN NHANH (21/09/2026).
 *
 * CRM khoá nguồn đơn từ 12/09 nên không ai sửa được lúc lên đơn — nhưng người có tài
 * khoản Nhanh riêng vẫn vào Nhanh sửa đơn SAU khi tạo. Đo 20/09: 3 đơn bị đổi TLsale →
 * CSKH, chị QL theo dõi doanh số theo nguồn nên mất ba đơn mà không có dấu hiệu nào.
 * Khối này nói thẳng đơn nào lệch, gửi gì, Nhanh đang ghi gì.
 *
 * Đơn CÓ ghi đè nguồn theo người (Project & webhook) thì CRM gửi đúng nguồn đó nên
 * không còn lệch — khối này tự im.
 */
export function NguonLechPanel({ rows }: { rows: DonLechNguon[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="border-accent-warm/35 bg-accent-warm/[0.06] rounded-xl border p-3">
      <p className="text-accent-warm flex items-center gap-1.5 text-sm font-semibold">
        <TriangleAlert className="size-4" aria-hidden />
        {rows.length} đơn bị đổi nguồn trên Nhanh
      </p>
      <p className="text-muted-foreground mt-0.5 text-xs">
        CRM gửi một nguồn, Nhanh đang ghi nguồn khác — đơn đã bị sửa tay bên Nhanh sau
        khi tạo. Nếu người này cần nguồn riêng, khai ở <b>Project &amp; webhook → Giao
        hàng Nhanh.vn → Nguồn riêng theo người</b> để CRM gửi đúng ngay từ đầu.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr className="text-left">
              <th className="py-1 pr-2 font-medium">Mã đơn</th>
              <th className="py-1 pr-2 font-medium">Lúc tạo</th>
              <th className="py-1 pr-2 font-medium">Người lên</th>
              <th className="py-1 pr-2 font-medium">Khách</th>
              <th className="py-1 font-medium">Nguồn</th>
            </tr>
          </thead>
          <tbody className="divide-border/60 divide-y">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-1.5 pr-2 font-mono whitespace-nowrap">
                  {r.nhanhOrderId ?? "—"}
                </td>
                <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                  {formatDateTime(r.createdAt)}
                </td>
                <td className="py-1.5 pr-2">{r.nguoiLen ?? "—"}</td>
                <td className="py-1.5 pr-2">
                  <Link
                    href={`/lead/${r.leadId}`}
                    className="hover:underline"
                  >
                    {r.customerName}
                  </Link>
                </td>
                <td className="py-1.5 whitespace-nowrap">
                  <span className="text-muted-foreground line-through">{r.guiDi}</span>
                  <span className="text-muted-foreground"> → </span>
                  <span className="text-accent-warm font-semibold">{r.nhanhGhi}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
