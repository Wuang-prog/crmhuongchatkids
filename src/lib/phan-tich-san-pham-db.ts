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
    // 03/11/2026: tháng đang chạy có `den` = bây giờ (đổi từng mili giây) → trước đây KHÔNG BAO GIỜ trúng nhớ tạm.
    // Làm tròn theo khung 5 phút như denTruoc — số cũ tối đa 5 phút, đúng ý "nhớ tạm 5 phút" ở trên.
    Math.floor(den.getTime() / NHO_MS),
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
    -- 03/11/2026 (chủ: "tăng tốc độ tải trang"): trước mỗi cột là một truy vấn con quét lại "dong" / "ky" cho
    -- TỪNG sản phẩm (So sánh tháng gọi 300 SP → 3,6 giây mỗi lần mở). Nay gom nhóm một lượt, cùng định nghĩa.
    -- Mã rỗng → '' (trước so bằng "is not distinct from" để gộp dòng không mã) — cùng cách gộp.
    with dong as (
      select s.id as don_id,
             s.status::text as st,
             s.created_at as luc,
             nullif(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), '') as sdt,
             coalesce(${maDongSql("p")}, '') as ma,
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
    ),
    a as (
      select ma, max(ten_don) as ten_don,
             sum(sl) filter (where tien > 0) as sl,
             sum(sl) filter (where tien <= 0) as sl_tang,
             count(distinct don_id) as don,
             count(distinct sdt) as khach
      from ky where ma in (select ma from dau) group by ma
    ),
    truoc as (
      select ma, sum(tien) as tien_truoc from dong
      where ma in (select ma from dau) and st not in ('huy', 'tra_hang') and luc >= ${tuTruoc} and luc <= ${denTruoc}
      group by ma
    ),
    huy as (
      select ma, count(distinct don_id) as don_huy from dong
      where ma in (select ma from dau) and st in ('huy', 'tra_hang') and luc >= ${tu} and luc <= ${den}
      group by ma
    ),
    cu as (
      select distinct ma, sdt from dong
      where ma in (select ma from dau) and sdt is not null and luc < ${tu} and st not in ('huy', 'tra_hang')
    ),
    kc as (
      select k.ma, count(distinct k.sdt) as khach_cu
      from ky k join cu on cu.ma = k.ma and cu.sdt = k.sdt
      group by k.ma
    ),
    np as (
      select nhanh_id::text as ma, name from nhanh_products
      where business_id = (select coalesce((select nullif(ns.nhanh_business_id, '') from nhanh_settings ns where ns.project_id = ${projectId}), ''))
    )
    select nullif(t.ma, '') as ma,
           -- Tên theo ĐÚNG cửa hàng của job (03/10/2026): Canxi Hàn (HCMAB 186) ≠ Chăn xanh (HC COS 186).
           coalesce((select max(np.name) from np where np.ma = t.ma), a.ten_don) as ten,
           a.sl, a.sl_tang, t.tien, tr.tien_truoc, a.don, a.khach, kc.khach_cu, h.don_huy,
           (select sum(k.tien) from ky k) as tong
    from dau t
    left join a on a.ma = t.ma
    left join truoc tr on tr.ma = t.ma
    left join huy h on h.ma = t.ma
    left join kc on kc.ma = t.ma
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
