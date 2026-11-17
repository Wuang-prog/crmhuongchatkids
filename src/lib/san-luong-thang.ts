import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { khoaCuaHang } from "@/lib/nhanh-cred";
import { dongSpSql, donTinhDoanhThuSql, maDongSql, slDongSql, tenDongSql, tienDongSql } from "@/lib/tien-hang-don";

// ════════════════════════════════════════════════════════════════════════════
// BÁO CÁO SẢN LƯỢNG THEO THÁNG (17/11/2026 — chủ: "thêm cho tôi phần báo cáo sản lượng theo tháng"). Mỗi sản phẩm một dòng × 12 tháng
// của năm. CÙNG cách đếm "Sản lượng bán" ở So sánh tháng (so-sanh-thang.ts) để hai trang không lệch:
//   · đội bán = đơn Nhanh TÍNH DOANH THU (donTinhDoanhThuSql: lên trong tháng theo ngày lên đơn, trừ huỷ / hoàn, ẩn khách sỉ với người
//     không phải admin), chỉ dòng CÓ TIỀN; dòng 0đ = quà tặng, đếm riêng cột "Tặng";
//   · Shopee = don_san (đơn sàn kéo từ Nhanh), trừ huỷ / hoàn, theo ngày tạo đơn.
// Gom theo MÃ SP Nhanh; tên + mã hàng lấy từ danh mục ĐÚNG cửa hàng của job (mã số trùng giữa cửa hàng).
// ════════════════════════════════════════════════════════════════════════════

export type NguonSanLuong = "tat_ca" | "doi_ban" | "shopee";

export type DongSanLuong = {
  id: string;
  maHang: string | null;
  ten: string;
  /** 12 phần tử: tháng 1…12. */
  sl: number[];
  tien: number[];
  tang: number;
  tongSl: number;
  tongTien: number;
};

export type BaoCaoSanLuong = {
  nam: number;
  dong: DongSanLuong[];
  tongSl: number[];
  tongTien: number[];
  tongTang: number;
  coShopee: boolean;
};

export async function sanLuongTheoThang(projectId: number, nam: number, nguon: NguonSanLuong, user: Pick<User, "role">): Promise<BaoCaoSanLuong> {
  const from = new Date(`${nam}-01-01T00:00:00+07:00`);
  const to = new Date(new Date(`${nam + 1}-01-01T00:00:00+07:00`).getTime() - 1);
  type Hang = { thang: string; id: string | null; ten: string | null; sl: string | null; tang: string | null; tien: string | null };
  const [doiBan, shopee, coSan] = await Promise.all([
    nguon === "shopee"
      ? Promise.resolve({ rows: [] as Hang[] })
      : db.transaction(async (tx) => {
          await tx.execute(sql`set local statement_timeout = '25s'`);
          return tx.execute<Hang>(sql`
            with d as (
              select to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'MM') as thang, ${maDongSql("p")} as id, ${tenDongSql("p")} as ten,
                     ${slDongSql("p")} as sl, ${tienDongSql("s", "p")} as tien
              from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
              where ${donTinhDoanhThuSql("s", projectId, from, to, user)}
            )
            select thang, id, max(ten) as ten, sum(sl) filter (where tien > 0) as sl, sum(sl) filter (where tien <= 0) as tang,
                   sum(tien) filter (where tien > 0) as tien
            from d group by 1, 2`);
        }),
    nguon === "doi_ban"
      ? Promise.resolve({ rows: [] as Hang[] })
      : db.execute<Hang>(sql`
          select to_char(d.tao_luc at time zone 'Asia/Ho_Chi_Minh', 'MM') as thang, p->>'id' as id, max(p->>'ten') as ten,
                 sum((p->>'sl')::numeric) filter (where coalesce((p->>'tien')::numeric, 0) > 0) as sl,
                 sum((p->>'sl')::numeric) filter (where coalesce((p->>'tien')::numeric, 0) <= 0) as tang,
                 sum((p->>'tien')::numeric) filter (where coalesce((p->>'tien')::numeric, 0) > 0) as tien
          from don_san d, jsonb_array_elements(d.san_pham) p
          where d.project_id = ${projectId} and d.tao_luc >= ${from.toISOString()}::timestamptz and d.tao_luc <= ${to.toISOString()}::timestamptz
            and d.trang_thai not in ('huy', 'tra_hang')
          group by 1, 2`),
    db.execute<{ c: boolean }>(sql`select exists (select 1 from don_san where project_id = ${projectId}) as c`),
  ]);

  const theoId = new Map<string, DongSanLuong>();
  for (const x of [...doiBan.rows, ...shopee.rows]) {
    const id = x.id && x.id.trim() ? x.id.trim() : `ten:${x.ten ?? "?"}`;
    const d = theoId.get(id) ?? { id, maHang: null, ten: x.ten ?? "(không tên)", sl: Array(12).fill(0), tien: Array(12).fill(0), tang: 0, tongSl: 0, tongTien: 0 };
    const t = Number(x.thang) - 1;
    if (t >= 0 && t < 12) {
      d.sl[t] += Number(x.sl) || 0;
      d.tien[t] += Number(x.tien) || 0;
    }
    d.tang += Number(x.tang) || 0;
    theoId.set(id, d);
  }

  // Tên + mã hàng theo danh mục của đúng cửa hàng job.
  const ids = [...theoId.keys()].filter((k) => /^\d+$/.test(k));
  const khoa = ids.length ? await khoaCuaHang(projectId) : null;
  if (ids.length && khoa != null) {
    const r = await db.execute<{ nhanh_id: number; code: string | null; name: string }>(sql`
      select nhanh_id, code, name from nhanh_products where business_id = ${khoa} and nhanh_id = any(${sql.raw(`'{${ids.join(",")}}'::int[]`)})`);
    for (const p of r.rows) {
      const d = theoId.get(String(p.nhanh_id));
      if (d) {
        d.maHang = p.code;
        d.ten = p.name;
      }
    }
  }

  const dong = [...theoId.values()]
    .map((d) => ({ ...d, tongSl: d.sl.reduce((a, b) => a + b, 0), tongTien: d.tien.reduce((a, b) => a + b, 0) }))
    .filter((d) => d.tongSl > 0 || d.tang > 0)
    .sort((a, b) => b.tongSl - a.tongSl || b.tongTien - a.tongTien || a.ten.localeCompare(b.ten, "vi"));
  const tongSl = Array.from({ length: 12 }, (_, i) => dong.reduce((s, d) => s + d.sl[i], 0));
  const tongTien = Array.from({ length: 12 }, (_, i) => dong.reduce((s, d) => s + d.tien[i], 0));
  return { nam, dong, tongSl, tongTien, tongTang: dong.reduce((s, d) => s + d.tang, 0), coShopee: Boolean(coSan.rows[0]?.c) };
}
