import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { dongSpSql, slDongSql, tienDongSql, maDongSql, tenDongSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";
import type { PhanTichSp } from "@/lib/phan-tich-san-pham";

/**
 * TOP SẢN PHẨM + PHÂN TÍCH (28/09/2026) — cùng nguồn với Top 5 cũ (dòng SP của đơn Nhanh,
 * `lib/tien-hang-don.ts`, theo NGÀY LÊN ĐƠN, trừ huỷ/hoàn, khách sỉ ẩn với người không
 * phải admin) nên doanh thu từng dòng KHÔNG đổi so với bảng cũ. Thêm:
 *   · cùng kỳ tháng trước: [tuTruoc, denTruoc] (cùng số ngày từ đầu tháng);
 *   · số đơn, số khách (theo SĐT lead), khách cũ = đã mua SP này TRƯỚC kỳ;
 *   · đơn huỷ/hoàn trong kỳ có SP đó.
 * Một truy vấn. `tongDoanhThu` = tiền hàng mọi SP trong kỳ (mẫu số tỉ trọng).
 */
/**
 * NHỚ TẠM 5 PHÚT (28/09/2026 — rà tốc độ: truy vấn này 0,43 giây/lần, chậm nhất app, chạy
 * mỗi lần mở Dashboard). Số bán theo tháng không cần chính xác từng giây. Trên globalThis
 * vì Next có thể đóng gói nhiều bản module.
 */
const NHO_MS = 5 * 60_000;
const g = globalThis as {
  __phanTichSp?: Map<string, { luc: number; kq: Promise<{ ds: PhanTichSp[]; tongDoanhThu: number }> }>;
};
const nho = (g.__phanTichSp ??= new Map());

export async function phanTichSanPham(
  ...thamSo: Parameters<typeof phanTichSanPhamGoc>
): Promise<{ ds: PhanTichSp[]; tongDoanhThu: number }> {
  const [projectId, tu, den, tuTruoc, denTruoc, user, soDong] = thamSo;
  const bayGio = Date.now();
  const khoa = [
    projectId,
    tu.getTime(),
    den.getTime(),
    tuTruoc.getTime(),
    Math.floor(denTruoc.getTime() / NHO_MS),
    canSeeWholesale(user) ? "si" : "le",
    soDong ?? 5,
  ].join("|");
  const cu = nho.get(khoa);
  if (cu && bayGio - cu.luc < NHO_MS) return cu.kq;
  const kq = phanTichSanPhamGoc(...thamSo);
  nho.set(khoa, { luc: bayGio, kq });
  kq.catch(() => nho.delete(khoa));
  if (nho.size > 50) for (const [k, v] of nho) if (bayGio - v.luc >= NHO_MS) nho.delete(k);
  return kq;
}

async function phanTichSanPhamGoc(
  projectId: number,
  tu: Date,
  den: Date,
  tuTruoc: Date,
  denTruoc: Date,
  user: Pick<User, "role">,
  soDong = 5,
): Promise<{ ds: PhanTichSp[]; tongDoanhThu: number }> {
  const locSi = canSeeWholesale(user)
    ? sql``
    : sql`and not exists (select 1 from leads wl where wl.id = s.lead_id and wl.wholesale = true)`;
  const r = await db.execute<{
    ma: string | null;
    ten: string | null;
    sl: string | null;
    sl_tang: string | null;
    tien: string | null;
    tien_truoc: string | null;
    don: string | null;
    khach: string | null;
    khach_cu: string | null;
    don_huy: string | null;
    tong: string | null;
  }>(sql`
    with dong as (
      select s.id as don_id,
             s.status::text as st,
             s.created_at as luc,
             nullif(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), '') as sdt,
             ${maDongSql("p")} as ma,
             ${tenDongSql("p")} as ten_don,
             ${slDongSql("p")} as sl,
             ${tienDongSql("s", "p")} as tien
      from shipping_orders s
      left join leads l on l.id = s.lead_id
      cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
      where s.project_id = ${projectId}
        and s.nhanh_order_id is not null
        and s.is_mock = false
        and s.created_at <= ${den}
        ${locSi}
    ),
    ky as (
      select * from dong where luc >= ${tu} and luc <= ${den} and st not in ('huy', 'tra_hang')
    ),
    dau as (
      select ma, sum(tien) as tien
      from ky group by ma having sum(tien) > 0
      order by sum(tien) desc limit ${soDong}
    )
    select t.ma,
           -- Tên theo ĐÚNG cửa hàng của job (03/10/2026): trước "limit 1" không lọc cửa hàng →
           -- Canxi Hàn (HCMAB 186) hiện thành "Chăn xanh" (HC COS 186). Xem chi-phi.ts.
           coalesce((select np.name from nhanh_products np
                      where np.nhanh_id::text = t.ma and np.business_id = (select coalesce((select nullif(ns.nhanh_business_id, '') from nhanh_settings ns where ns.project_id = ${projectId}), ''))),
                    (select max(k.ten_don) from ky k where k.ma is not distinct from t.ma)) as ten,
           (select sum(k.sl) filter (where k.tien > 0) from ky k where k.ma is not distinct from t.ma) as sl,
           (select sum(k.sl) filter (where k.tien <= 0) from ky k where k.ma is not distinct from t.ma) as sl_tang,
           t.tien,
           (select sum(d.tien) from dong d
             where d.ma is not distinct from t.ma and d.st not in ('huy', 'tra_hang')
               and d.luc >= ${tuTruoc} and d.luc <= ${denTruoc}) as tien_truoc,
           (select count(distinct k.don_id) from ky k where k.ma is not distinct from t.ma) as don,
           (select count(distinct k.sdt) from ky k where k.ma is not distinct from t.ma) as khach,
           (select count(distinct k.sdt) from ky k
             where k.ma is not distinct from t.ma and k.sdt is not null
               and exists (select 1 from dong c
                            where c.sdt = k.sdt and c.ma is not distinct from t.ma
                              and c.luc < ${tu} and c.st not in ('huy', 'tra_hang'))) as khach_cu,
           (select count(distinct d.don_id) from dong d
             where d.ma is not distinct from t.ma and d.st in ('huy', 'tra_hang')
               and d.luc >= ${tu} and d.luc <= ${den}) as don_huy,
           (select sum(k.tien) from ky k) as tong
    from dau t
    order by t.tien desc`);
  const ds = r.rows.map((x) => ({
    nhanhId: x.ma && /^\d+$/.test(x.ma) ? Number(x.ma) : null,
    ten: x.ten ?? "(không tên)",
    soLuong: Number(x.sl ?? 0),
    soLuongTang: Number(x.sl_tang ?? 0),
    doanhThu: Number(x.tien ?? 0),
    doanhThuKyTruoc: Number(x.tien_truoc ?? 0),
    soDon: Number(x.don ?? 0),
    soKhach: Number(x.khach ?? 0),
    khachCu: Number(x.khach_cu ?? 0),
    soDonHuy: Number(x.don_huy ?? 0),
  }));
  return { ds, tongDoanhThu: Number(r.rows[0]?.tong ?? 0) };
}
