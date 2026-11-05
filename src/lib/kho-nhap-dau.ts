import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { lucGhiPhieu, tinhDongPhieu } from "@/lib/kho-nhap-dau-thuan";

// ════════════════════════════════════════════════════════════════════════════
// TỒN ĐẦU THEO NGÀY + PHIẾU NHẬP KHO (05/11/2026 — chủ: nhập số dư ban đầu như phần mềm kế toán; "Tồn 1/11 nhưng hôm nay
// 5/11 mới nhập thì tồn đầu được đưa về ngày 1/11, không phải ngày lập phiếu"). Cách tính ở soLieuKhoCrm (lib/kho-crm.ts):
//   tồn của mã có tồn đầu = SL tồn đầu + nhập từ ngày đó − xuất từ ngày đó. Mã chưa nhập tồn đầu tính như cũ.
// Không ghi gì sang Nhanh và không đổi giá vốn đang dùng.
// ════════════════════════════════════════════════════════════════════════════

/**
 * Chủ chốt 05/11/2026: từ nay lập phiếu nhập trong CRM để có giá vốn. Phiếu nhập trên Nhanh từ ngày đó vẫn được cộng số lượng
 * (không có đơn giá, không vào giá bình quân) nên liệt kê ra để kiểm tra có lập trùng không.
 */
export const NGAY_LAP_PHIEU_CRM = "2026-11-05";
export type PhieuNhanhCanXem = { nguonId: string; ten: string | null; ma: string | null; sl: number; luc: string; ghiChu: string | null };

export async function phieuNhanhCanXem(khoa: string): Promise<PhieuNhanhCanXem[]> {
  const r = await db.execute<{ nguon_id: string; ten: string | null; ma: string | null; sl: number; luc: string; ghi_chu: string | null }>(sql`
    select k.nguon_id, p.name as ten, p.code as ma, k.sl, k.luc, k.ghi_chu
    from kho_nhap k left join nhanh_products p on p.business_id = k.khoa and p.nhanh_id = k.nhanh_product_id
    where k.khoa = ${khoa} and k.loai = 'phieu' and k.sl > 0 and k.luc >= (${NGAY_LAP_PHIEU_CRM}::date::timestamp at time zone 'Asia/Ho_Chi_Minh')
    order by k.luc desc limit 30`);
  return r.rows.map((x) => ({ nguonId: x.nguon_id, ten: x.ten, ma: x.ma, sl: Number(x.sl), luc: new Date(x.luc).toISOString(), ghiChu: x.ghi_chu }));
}

export type DongTonDau = { pid: number; ten: string | null; ma: string | null; ngay: string; sl: number; giaTri: number; ghiChu: string | null; boi: string | null; luc: string };

export async function dsTonDau(khoa: string): Promise<DongTonDau[]> {
  const r = await db.execute<{ pid: number; ten: string | null; ma: string | null; ngay: string; sl: number; gia_tri: string; ghi_chu: string | null; boi: string | null; luc: string }>(sql`
    select t.nhanh_product_id as pid, p.name as ten, p.code as ma, to_char(t.ngay, 'YYYY-MM-DD') as ngay, t.sl, t.gia_tri, t.ghi_chu, u.display_name as boi, t.luc
    from kho_ton_dau t
    left join nhanh_products p on p.business_id = t.khoa and p.nhanh_id = t.nhanh_product_id
    left join users u on u.id = t.boi
    where t.khoa = ${khoa}
    order by t.ngay desc, p.name`);
  return r.rows.map((x) => ({ pid: Number(x.pid), ten: x.ten, ma: x.ma, ngay: x.ngay, sl: Number(x.sl), giaTri: Number(x.gia_tri) || 0, ghiChu: x.ghi_chu, boi: x.boi, luc: new Date(x.luc).toISOString() }));
}

/** Ghi / thay tồn đầu. `giaTri` null = giữ giá trị đang có (người không được xem tiền không sửa được số tiền). */
export async function ghiTonDau(
  khoa: string,
  ds: { pid: number; ngay: string; sl: number; giaTri: number | null; ghiChu: string }[],
  userId: number,
): Promise<number> {
  if (!ds.length) return 0;
  // Tách hai nhóm: dòng để trống giá trị phải GIỮ số đang có, kể cả khi cùng file có dòng khác nhập giá trị.
  const ghiNhom = async (nhom: typeof ds, capNhatTien: boolean) => {
    if (!nhom.length) return 0;
    const r = await db.execute(sql`
      insert into kho_ton_dau (khoa, nhanh_product_id, ngay, sl, gia_tri, ghi_chu, boi, luc)
      values ${sql.join(nhom.map((d) => sql`(${khoa}, ${d.pid}, ${d.ngay}::date, ${d.sl}, ${d.giaTri ?? 0}, ${d.ghiChu || null}, ${userId}, now())`), sql`, `)}
      on conflict (khoa, nhanh_product_id) do update set
        ngay = excluded.ngay, sl = excluded.sl, ghi_chu = excluded.ghi_chu, boi = excluded.boi, luc = now()
        ${capNhatTien ? sql`, gia_tri = excluded.gia_tri` : sql``}`);
    return r.rowCount ?? 0;
  };
  return (await ghiNhom(ds.filter((d) => d.giaTri != null), true)) + (await ghiNhom(ds.filter((d) => d.giaTri == null), false));
}

export async function xoaTonDau(khoa: string, pid: number): Promise<boolean> {
  const r = await db.execute(sql`delete from kho_ton_dau where khoa = ${khoa} and nhanh_product_id = ${pid}`);
  return (r.rowCount ?? 0) > 0;
}

export type PhieuNhapCrm = {
  id: number;
  soPhieu: string;
  ngay: string;
  ncc: string | null;
  nguoiGiao: string | null;
  nvMua: string | null;
  dienGiai: string | null;
  tongTien: number;
  tienCk: number;
  giaTri: number;
  boi: string | null;
  dong: { pid: number; ten: string | null; ma: string | null; sl: number; donGia: number; tyLeCk: number; tienCk: number; giaTri: number }[];
};

export async function dsPhieuNhap(khoa: string, gioiHan = 100): Promise<PhieuNhapCrm[]> {
  const r = await db.execute<{
    id: number; so_phieu: string; ngay: string; ncc: string | null; nguoi_giao: string | null; nv_mua: string | null; dien_giai: string | null;
    tong_tien: string; tien_ck: string; gia_tri: string; boi: string | null;
    dong: { pid: number; ten: string | null; ma: string | null; sl: number; don_gia: number; ty_le_ck: number; tien_ck: number; gia_tri: number }[] | null;
  }>(sql`
    select f.id, f.so_phieu, to_char(f.ngay, 'YYYY-MM-DD') as ngay, f.ncc, f.nguoi_giao, f.nv_mua, f.dien_giai, f.tong_tien, f.tien_ck, f.gia_tri, u.display_name as boi,
      (select jsonb_agg(jsonb_build_object('pid', d.nhanh_product_id, 'ten', p.name, 'ma', p.code, 'sl', d.sl, 'don_gia', d.don_gia, 'ty_le_ck', d.ty_le_ck, 'tien_ck', d.tien_ck, 'gia_tri', d.gia_tri) order by d.id)
         from kho_phieu_nhap_dong d left join nhanh_products p on p.business_id = f.khoa and p.nhanh_id = d.nhanh_product_id
        where d.phieu_id = f.id) as dong
    from kho_phieu_nhap f left join users u on u.id = f.boi
    where f.khoa = ${khoa}
    order by f.ngay desc, f.id desc limit ${gioiHan}`);
  return r.rows.map((x) => ({
    id: Number(x.id), soPhieu: x.so_phieu, ngay: x.ngay, ncc: x.ncc, nguoiGiao: x.nguoi_giao, nvMua: x.nv_mua, dienGiai: x.dien_giai,
    tongTien: Number(x.tong_tien) || 0, tienCk: Number(x.tien_ck) || 0, giaTri: Number(x.gia_tri) || 0, boi: x.boi,
    dong: (x.dong ?? []).map((d) => ({ pid: Number(d.pid), ten: d.ten, ma: d.ma, sl: Number(d.sl), donGia: Number(d.don_gia) || 0, tyLeCk: Number(d.ty_le_ck) || 0, tienCk: Number(d.tien_ck) || 0, giaTri: Number(d.gia_tri) || 0 })),
  }));
}

/** Lập phiếu: một giao dịch, cộng vào sổ kho_nhap với lúc = ngày đã chọn. */
export async function taoPhieuNhap(v: {
  khoa: string;
  mocLuc: string;
  homNay: string;
  ngay: string;
  ncc: string;
  nguoiGiao: string;
  nvMua: string;
  dienGiai: string;
  dong: { pid: number; sl: number; donGia: number; tyLeCk: number }[];
  userId: number;
}): Promise<{ id: number; soPhieu: string }> {
  const tinh = v.dong.map((d) => ({ ...d, ...tinhDongPhieu(d.sl, d.donGia, d.tyLeCk) }));
  const tong = tinh.reduce((t, d) => ({ tien: t.tien + d.thanhTien, ck: t.ck + d.tienCk, tri: t.tri + d.giaTri }), { tien: 0, ck: 0, tri: 0 });
  const luc = lucGhiPhieu(v.ngay, v.homNay, v.mocLuc).toISOString();
  return db.transaction(async (tx) => {
    const r = await tx.execute<{ id: number }>(sql`
      insert into kho_phieu_nhap (khoa, ngay, ncc, nguoi_giao, nv_mua, dien_giai, tong_tien, tien_ck, gia_tri, boi)
      values (${v.khoa}, ${v.ngay}::date, ${v.ncc || null}, ${v.nguoiGiao || null}, ${v.nvMua || null}, ${v.dienGiai || null}, ${tong.tien}, ${tong.ck}, ${tong.tri}, ${v.userId})
      returning id`);
    const id = Number(r.rows[0].id);
    const soPhieu = `NK${String(id).padStart(5, "0")}`;
    await tx.execute(sql`update kho_phieu_nhap set so_phieu = ${soPhieu} where id = ${id}`);
    await tx.execute(sql`
      insert into kho_phieu_nhap_dong (phieu_id, nhanh_product_id, sl, don_gia, ty_le_ck, tien_ck, gia_tri)
      values ${sql.join(tinh.map((d) => sql`(${id}, ${d.pid}, ${d.sl}, ${Math.round(d.donGia)}, ${d.tyLeCk}, ${d.tienCk}, ${d.giaTri})`), sql`, `)}`);
    await tx.execute(sql`
      insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, boi, luc)
      values ${sql.join(tinh.map((d, i) => sql`(${v.khoa}, ${d.pid}, ${d.sl}, 'phieu_crm', ${`pn:${id}:${i}`}, ${`${soPhieu}${v.ncc ? ` · ${v.ncc}` : ""}`}, ${v.userId}, ${luc}::timestamptz)`), sql`, `)}`);
    return { id, soPhieu };
  });
}

/** Xoá phiếu: bỏ luôn phần đã cộng vào sổ. */
export async function xoaPhieuNhap(khoa: string, id: number): Promise<string | null> {
  return db.transaction(async (tx) => {
    const r = await tx.execute<{ so_phieu: string }>(sql`delete from kho_phieu_nhap where id = ${id} and khoa = ${khoa} returning so_phieu`);
    if (!r.rows[0]) return null;
    await tx.execute(sql`delete from kho_nhap where khoa = ${khoa} and loai = 'phieu_crm' and nguon_id like ${`pn:${id}:%`}`);
    return r.rows[0].so_phieu;
  });
}
