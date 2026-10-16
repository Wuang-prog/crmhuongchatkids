import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { cauHinhTaiChinh, chiPhi, users, type User } from "@/db/schema";
import { vnDateString } from "@/lib/format";
import { layChiTieuMetaJob, type ChiTieuMeta } from "@/lib/chi-tieu-meta";
import { laLoaiChiPhi, type LoaiChiPhi, type TongChiPhi } from "@/lib/tai-chinh";
import { dongSpSql, donTinhDoanhThuSql, slDongSql, tienDongSql, maDongSql, tenDongSql } from "@/lib/tien-hang-don";

// SỔ CHI PHÍ + GIÁ VỐN + TOP SẢN PHẨM (25/09/2026). Phần tính thuần ở lib/tai-chinh.ts.

export type DongChiPhi = {
  id: number;
  ngay: string;
  loai: LoaiChiPhi;
  soTien: number;
  ghiChu: string | null;
  nguonPage: string | null;
  nguoiNhap: string | null;
  nguoiNhapId: number;
};

/** Ngày lịch VN (YYYY-MM-DD) của hai đầu kỳ — cột `ngay` là `date`, so bằng chuỗi. */
export function kyThanhNgay(from: Date, to: Date): { tu: string; den: string } {
  return { tu: vnDateString(from), den: vnDateString(to) };
}

export async function docSoChiPhi(
  projectId: number,
  tu: string,
  den: string,
): Promise<DongChiPhi[]> {
  const rows = await db
    .select({
      id: chiPhi.id,
      ngay: chiPhi.ngay,
      loai: chiPhi.loai,
      soTien: chiPhi.soTien,
      ghiChu: chiPhi.ghiChu,
      nguonPage: chiPhi.nguonPage,
      nguoiNhap: users.displayName,
      nguoiNhapId: chiPhi.nguoiNhap,
    })
    .from(chiPhi)
    .leftJoin(users, eq(users.id, chiPhi.nguoiNhap))
    .where(and(eq(chiPhi.projectId, projectId), gte(chiPhi.ngay, tu), lte(chiPhi.ngay, den)))
    .orderBy(desc(chiPhi.ngay), desc(chiPhi.id));
  return rows.map((r) => ({ ...r, soTien: Number(r.soTien) }));
}

export async function docGiaVonPhanTram(projectId: number): Promise<number | null> {
  const r = await db.query.cauHinhTaiChinh.findFirst({
    where: eq(cauHinhTaiChinh.projectId, projectId),
  });
  // numeric(5,2) về tới JS là CHUỖI "35.00".
  return r?.giaVonPhanTram == null ? null : Number(r.giaVonPhanTram);
}

/** Tổng chi phí của kỳ: sổ nhập tay theo loại + chi tiêu Meta tự lấy. */
export async function tongChiPhiKy(
  projectId: number,
  tu: string,
  den: string,
): Promise<{ tong: TongChiPhi; meta: ChiTieuMeta }> {
  const [theoLoaiR, meta] = await Promise.all([
    db
      .select({ loai: chiPhi.loai, so: sql<string>`sum(${chiPhi.soTien})` })
      .from(chiPhi)
      .where(and(eq(chiPhi.projectId, projectId), gte(chiPhi.ngay, tu), lte(chiPhi.ngay, den)))
      .groupBy(chiPhi.loai),
    layChiTieuMetaJob(projectId, tu, den),
  ]);
  const theoLoai: TongChiPhi["theoLoai"] = {};
  for (const r of theoLoaiR) if (laLoaiChiPhi(r.loai)) theoLoai[r.loai] = Number(r.so);
  return { tong: { adsMeta: meta.ok ? meta.spend : null, theoLoai }, meta };
}

export type SanPhamBanChay = {
  nhanhId: number | null;
  ten: string;
  /** Số lượng BÁN (dòng có tiền) — quà tặng giá 0 đếm riêng. */
  soLuong: number;
  soLuongTang: number;
  doanhThu: number;
};

/**
 * TOP SẢN PHẨM theo tiền hàng, trên MỌI đơn Nhanh của kỳ (đơn CRM tạo + đơn lên thẳng
 * trên Nhanh), trừ huỷ/hoàn — cùng định nghĩa tiền với tab Sale (lib/tien-hang-don.ts).
 * Gom theo MÃ SP Nhanh (tên trên đơn có biến thể "… (KM)"), tên lấy từ danh mục đã đồng bộ.
 */
export async function topSanPham(
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
  soDong = 5,
): Promise<SanPhamBanChay[]> {
  const r = await db.execute<{
    ma: string | null;
    ten: string | null;
    sl: string | null;
    sl_tang: string | null;
    tien: string | null;
  }>(sql`
    with dong as (
      select ${maDongSql("p")} as ma,
             ${tenDongSql("p")} as ten_don,
             ${slDongSql("p")} as sl,
             ${tienDongSql("s", "p")} as tien
      from shipping_orders s
      cross join lateral jsonb_array_elements(${dongSpSql("s")}) p
      where ${donTinhDoanhThuSql("s", projectId, from, to, user)}
    )
    select d.ma,
           coalesce(max(np.name), max(d.ten_don)) as ten,
           sum(d.sl) filter (where d.tien > 0) as sl,
           sum(d.sl) filter (where d.tien <= 0) as sl_tang,
           sum(d.tien) as tien
    from dong d
    -- So bằng CHUỖI: Postgres không hứa tính vế regex trước khi ép d.ma::int trong điều
    -- kiện JOIN — một mã lạ là cả truy vấn chết.
    -- TÊN THEO ĐÚNG CỬA HÀNG CỦA JOB (03/10/2026 — chủ hỏi "mã chăn xanh"): mã số Nhanh chỉ
    -- duy nhất TRONG MỘT cửa hàng — HCMAB 186 = Canxi Hàn, HC COS 186 = Chăn xanh (288 mã
    -- trùng). Trước lấy "dòng đầu theo business_id" → job HC COS hiện tên HCMAB. Lọc theo
    -- cửa hàng thì mỗi mã đúng một dòng, không nhân đôi doanh thu.
    left join nhanh_products np
      on np.nhanh_id::text = d.ma and np.business_id = (select coalesce((select nullif(ns.nhanh_business_id, '') from nhanh_settings ns where ns.project_id = ${projectId}), ''))
    group by d.ma
    having sum(d.tien) > 0
    order by sum(d.tien) desc
    limit ${soDong}`);
  return r.rows.map((x) => ({
    nhanhId: x.ma && /^\d+$/.test(x.ma) ? Number(x.ma) : null,
    ten: x.ten ?? "(không tên)",
    soLuong: Number(x.sl ?? 0),
    soLuongTang: Number(x.sl_tang ?? 0),
    doanhThu: Number(x.tien ?? 0),
  }));
}
