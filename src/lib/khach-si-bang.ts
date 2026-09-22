import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Số liệu cho màn QUẢN LÝ KHÁCH SỈ (chỉ admin) — 22/09/2026, sếp: "thêm 1 menu để quản
 * lý khách sỉ". Trước đây /wholesale chỉ là ô dán SĐT + đếm lead đang ẩn; admin muốn biết
 * khách nào đang mua, mua bao nhiêu, ai lâu rồi chưa lấy hàng.
 *
 * Khách sỉ gắn với lead qua SĐT đã chuẩn hoá (một số có thể có nhiều lead ở nhiều job).
 * Tiền lấy từ ĐƠN NHANH (`shipping_orders`) — đó là sự thật về giao hàng; đơn nội bộ giá 0
 * (vd "c mai lấy") vẫn đếm đơn nhưng không cộng tiền, đúng như Nhanh ghi.
 */

/** SĐT của lead (alias `l`) chuẩn hoá về 0xxxxxxxxx — khớp `normPhone` phía JS. */
const SDT_CHUAN = sql.raw(`case
  when regexp_replace(l.phone, '\\D', '', 'g') like '84%'
    then '0' || substring(regexp_replace(l.phone, '\\D', '', 'g') from 3)
  when regexp_replace(l.phone, '\\D', '', 'g') like '0%'
    then regexp_replace(l.phone, '\\D', '', 'g')
  else '0' || regexp_replace(l.phone, '\\D', '', 'g')
end`);

export type KhachSiDong = {
  id: number;
  phone: string;
  tenGoi: string | null;
  note: string | null;
  createdAt: Date;
  nguoiThem: string | null;
  /** Lead mới nhất của số này (để bấm mở hồ sơ). */
  leadId: number | null;
  tenLead: string | null;
  soLead: number;
  soDon: number;
  soDonThang: number;
  /** Tổng COD các đơn đã giao. */
  doanhSo: number;
  doanhSoThang: number;
  /** Đơn chưa xong (chờ xác nhận / đã xác nhận / đang giao). */
  dangXuLy: number;
  donGanNhat: Date | null;
  /** Số ngày từ đơn gần nhất tới giờ (tính ở CSDL). null = chưa có đơn. */
  soNgayChuaMua: number | null;
};

export async function layBangKhachSi(thangTu: Date): Promise<KhachSiDong[]> {
  const r = await db.execute(sql`
    with l as (
      select l.id, l.name, l.created_at, ${SDT_CHUAN} as p
      from leads l
      where l.wholesale = true
    ),
    ld as (
      select p, count(*)::int as so_lead,
        (array_agg(id order by created_at desc))[1] as lead_id,
        (array_agg(name order by created_at desc))[1] as ten_lead
      from l group by p
    ),
    d as (
      select l.p,
        count(*) filter (where s.status not in ('huy', 'tra_hang'))::int as so_don,
        count(*) filter (where s.status not in ('huy', 'tra_hang')
          and s.created_at >= ${thangTu})::int as so_don_thang,
        coalesce(sum(s.cod_amount) filter (where s.status = 'da_giao'), 0)::bigint as doanh_so,
        coalesce(sum(s.cod_amount) filter (where s.status = 'da_giao'
          and s.created_at >= ${thangTu}), 0)::bigint as doanh_so_thang,
        count(*) filter (where s.status in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao'))::int
          as dang_xu_ly,
        max(s.created_at) filter (where s.status not in ('huy', 'tra_hang')) as don_gan_nhat
      from l
      join shipping_orders s on s.lead_id = l.id and s.is_mock = false
      group by l.p
    )
    select w.id, w.phone, w.name as ten_goi, w.note, w.created_at,
      u.display_name as nguoi_them,
      ld.lead_id, ld.ten_lead, coalesce(ld.so_lead, 0) as so_lead,
      coalesce(d.so_don, 0) as so_don, coalesce(d.so_don_thang, 0) as so_don_thang,
      coalesce(d.doanh_so, 0) as doanh_so, coalesce(d.doanh_so_thang, 0) as doanh_so_thang,
      coalesce(d.dang_xu_ly, 0) as dang_xu_ly, d.don_gan_nhat,
      floor(extract(epoch from (now() - d.don_gan_nhat)) / 86400)::int as so_ngay
    from wholesale_customers w
    left join users u on u.id = w.created_by
    left join ld on ld.p = w.phone
    left join d on d.p = w.phone
  `);
  return (r.rows as Record<string, unknown>[]).map((x) => ({
    id: Number(x.id),
    phone: String(x.phone),
    tenGoi: (x.ten_goi as string | null) ?? null,
    note: (x.note as string | null) ?? null,
    createdAt: new Date(x.created_at as string),
    nguoiThem: (x.nguoi_them as string | null) ?? null,
    leadId: x.lead_id == null ? null : Number(x.lead_id),
    tenLead: (x.ten_lead as string | null) ?? null,
    soLead: Number(x.so_lead ?? 0),
    soDon: Number(x.so_don ?? 0),
    soDonThang: Number(x.so_don_thang ?? 0),
    doanhSo: Number(x.doanh_so ?? 0),
    doanhSoThang: Number(x.doanh_so_thang ?? 0),
    dangXuLy: Number(x.dang_xu_ly ?? 0),
    donGanNhat: x.don_gan_nhat ? new Date(x.don_gan_nhat as string) : null,
    soNgayChuaMua: x.so_ngay == null ? null : Number(x.so_ngay),
  }));
}

export type DonKhachSi = {
  id: number;
  leadId: number;
  tenKhach: string;
  nhanhOrderId: string | null;
  status: string;
  codAmount: number;
  createdAt: Date;
};

/** Đơn gần đây của mọi khách sỉ — để admin nhìn nhanh ai vừa lấy hàng. */
export async function donGanDayKhachSi(soDon = 20): Promise<DonKhachSi[]> {
  const r = await db.execute(sql`
    select s.id, s.lead_id, coalesce(nullif(s.customer_name, ''), l.name) as ten,
      s.nhanh_order_id, s.status, coalesce(s.cod_amount, 0) as cod, s.created_at
    from shipping_orders s
    join leads l on l.id = s.lead_id
    where l.wholesale = true and s.is_mock = false
    order by s.created_at desc
    limit ${soDon}
  `);
  return (r.rows as Record<string, unknown>[]).map((x) => ({
    id: Number(x.id),
    leadId: Number(x.lead_id),
    tenKhach: String(x.ten ?? ""),
    nhanhOrderId: (x.nhanh_order_id as string | null) ?? null,
    status: String(x.status),
    codAmount: Number(x.cod ?? 0),
    createdAt: new Date(x.created_at as string),
  }));
}
