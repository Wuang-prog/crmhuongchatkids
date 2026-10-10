import Link from "next/link";
import { sql, type SQL } from "drizzle-orm";
import { CircleAlert } from "lucide-react";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { canSeeWholesale } from "@/lib/wholesale";
import { tienHangDonSql } from "@/lib/tien-hang-don";
import { tenTrangThaiNhanh } from "@/lib/nhanh-trang-thai";
import { formatDateTime, formatMoney } from "@/lib/format";

const NHOM: Record<string, string> = { huy: "Huỷ", tra_hang: "Hoàn / thất bại" };

/**
 * ĐƠN KHÔNG TÍNH DOANH THU của một người trong kỳ (10/10/2026 — chủ: "sale Phương Ly có lên đơn ngày
 * 09/10 nhưng báo cáo không ghi nhận doanh thu"). Doanh thu = tiền hàng đơn LÊN trong kỳ, TRỪ đơn
 * huỷ / hoàn / thất bại. Đơn bị trừ trước đây không hiện ở đâu → người xem tưởng mất đơn. Khối
 * này liệt kê từng đơn bị trừ kèm trạng thái Nhanh (Thất bại, Đang chuyển hoàn, Khách hủy…).
 */
export async function DonKhongTinh({
  projectId,
  from,
  to,
  user,
  dk,
}: {
  projectId: number;
  from: Date;
  to: Date;
  user: Pick<User, "role">;
  dk: SQL;
}) {
  const anSi = canSeeWholesale(user) ? sql`` : sql`and coalesce(l.wholesale, false) = false`;
  const r = await db.execute<{ id: number; ma: string; st: string; ma_tt: number | null; luc: string; tien: string; ten: string | null }>(sql`
    select s.id, s.nhanh_order_id as ma, s.status::text as st, s.nhanh_trang_thai as ma_tt, s.created_at as luc,
           ${tienHangDonSql("s")} as tien, s.customer_name as ten
    from shipping_orders s left join leads l on l.id = s.lead_id
    where s.project_id = ${projectId} and s.is_mock = false and s.nhanh_order_id is not null
      and s.created_at >= ${from} and s.created_at <= ${to}
      and s.status in ('huy', 'tra_hang') and ${dk} ${anSi}
    order by s.created_at desc
    limit 50`);
  if (r.rows.length === 0) return null;
  const tong = r.rows.reduce((t, x) => t + (Number(x.tien) || 0), 0);
  return (
    <section className="hc-panel p-3">
      <h2 className="font-heading mb-1 flex items-center gap-1.5 text-sm font-semibold">
        <CircleAlert className="size-4 text-amber-600" aria-hidden /> Đơn không tính doanh thu ({r.rows.length} đơn · {formatMoney(tong)})
      </h2>
      <p className="text-muted-foreground mb-2 text-xs">
        Doanh thu = tiền hàng đơn lên trong kỳ, trừ đơn huỷ / hoàn / giao thất bại. Đơn thất bại được hãng giao lại thành công thì tự tính lại.
      </p>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {r.rows.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1">
            <Link href={`/tinh-trang-don/${x.id}`} className="min-w-0 truncate hover:underline">
              <span className="font-mono text-xs">#{x.ma}</span> · {x.ten ?? "—"}
              <span className="text-muted-foreground text-xs"> · {formatDateTime(x.luc)}</span>
            </Link>
            <span className="shrink-0 text-right text-xs">
              <span className="rounded bg-rose-500/10 px-1.5 py-0.5 font-medium text-rose-700 dark:text-rose-300">
                {tenTrangThaiNhanh(x.ma_tt) ?? NHOM[x.st] ?? x.st}
              </span>{" "}
              <span className="tabular-nums">{formatMoney(Number(x.tien) || 0)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
