import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";

/**
 * DOANH THU THEO ĐƠN NHANH — nguồn doanh thu DUY NHẤT của Dashboard (25/09/2026, chủ:
 * "Dashboard tính theo đơn Nhanh, không cần đặt lại mục tiêu 600tr").
 *
 * Trước đây Dashboard = lead chốt theo `closed_at` (real_value ĐƠN ĐẦU) + `resale_orders`
 * → BỎ SÓT đơn khách cũ mua lại mà đội Sale lên thẳng trên Nhanh: T9 hcmab 543tr so với
 * 774tr tiền hàng thật. Nay = tiền hàng mọi đơn Nhanh lên trong kỳ, trừ huỷ/hoàn
 * (định nghĩa ở lib/tien-hang-don.ts, dùng chung tab Sale & CSKH + Top 5 SP).
 */
export async function doanhThuDonNhanh(
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
): Promise<{ soDon: number; doanhThu: number }> {
  const r = await db.execute<{ so_don: number; doanh_thu: string | null }>(sql`
    select count(*)::int as so_don, sum(${tienHangDonSql("s")})::bigint as doanh_thu
    from shipping_orders s
    where ${donTinhDoanhThuSql("s", projectId, from, to, user)}`);
  return { soDon: Number(r.rows[0]?.so_don ?? 0), doanhThu: Number(r.rows[0]?.doanh_thu ?? 0) };
}

/** Như trên nhưng tách theo NGÀY lịch VN ("YYYY-MM-DD") — cho biểu đồ doanh thu 30 ngày. */
export async function doanhThuDonTheoNgay(
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
): Promise<Map<string, { soDon: number; doanhThu: number }>> {
  const r = await db.execute<{ ngay: string; so_don: number; doanh_thu: string | null }>(sql`
    select to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as ngay,
           count(*)::int as so_don,
           sum(${tienHangDonSql("s")})::bigint as doanh_thu
    from shipping_orders s
    where ${donTinhDoanhThuSql("s", projectId, from, to, user)}
    group by 1`);
  return new Map(
    r.rows.map((x) => [x.ngay, { soDon: Number(x.so_don), doanhThu: Number(x.doanh_thu ?? 0) }]),
  );
}
