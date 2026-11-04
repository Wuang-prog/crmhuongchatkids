import { Gem } from "lucide-react";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { requireRolePage } from "@/lib/scope";
import { PageHeader } from "@/components/page-header";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { SuaHangTv } from "./sua-hang-tv";

export const metadata = { title: "Hạng thành viên · Hương Chất Kids - CRM" };

/**
 * HẠNG THÀNH VIÊN DO ADMIN TỰ CHỈNH (30/09/2026 — chủ: "1 chức năng tài khoản admin có thể
 * tự điều chỉnh phân hạng khách hàng"). Đổi tên / mức tổng mua / % giảm / màu, thêm bớt
 * hạng. Có hiệu lực ngay: nhãn hạng tính lúc hiện từ `leads.tong_mua`, không cần tính lại.
 */
export default async function HangThanhVienPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin"]);
  const ds = await layDsHangTv();
  // Phân bố tổng mua (mọi job) theo bậc 1 triệu — để xem trước "đổi ngưỡng thì bao nhiêu
  // khách vào mỗi hạng" ngay trên trình duyệt, không phải lưu mới biết.
  const r = await db.execute<{ trieu: number; n: number }>(sql`
    select floor(tong_mua / 1000000)::int as trieu, count(*)::int as n
    from leads where tong_mua >= 1000000 group by 1 order by 1`);
  const phanBo = r.rows.map((x) => [Number(x.trieu), Number(x.n)] as [number, number]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        icon={Gem}
        title="Hạng thành viên"
        description="Phân hạng khách theo tổng đã mua — nhãn hạng, % giảm tự điền khi lên đơn, bộ lọc ở Thông tin khách hàng."
      />
      <SuaHangTv dsBanDau={ds} phanBo={phanBo} />
    </div>
  );
}
