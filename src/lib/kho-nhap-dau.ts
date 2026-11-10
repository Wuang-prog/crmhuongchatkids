import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { postV3 } from "@/lib/nhanh";
import { docKetQuaDayNhanh, lucGhiPhieu, moTaPhieuNhanh, tinhDongPhieu } from "@/lib/kho-nhap-dau-thuan";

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
  /** Lúc lập phiếu (khác ngày hạch toán `ngay`). */
  luc: string;
  nhanhTrangThai: string;
  nhanhBillId: number | null;
  nhanhLoi: string | null;
  thieuGia: boolean;
  dong: { id: number; pid: number; ten: string | null; ma: string | null; dvt: string | null; sl: number; donGia: number; tyLeCk: number; tienCk: number; giaTri: number }[];
};

/** Lọc như danh sách chứng từ mua hàng (10/11/2026): khoảng ngày hạch toán, tìm số phiếu / NCC / diễn giải / mã hàng. */
export type LocPhieu = { id?: number; tu?: string; den?: string; q?: string };

export async function dsPhieuNhap(khoa: string, loc: LocPhieu = {}, gioiHan = 500): Promise<PhieuNhapCrm[]> {
  const q = (loc.q ?? "").trim();
  const dk = sql.join(
    [
      sql`f.khoa = ${khoa}`,
      ...(loc.id ? [sql`f.id = ${loc.id}`] : []),
      ...(loc.tu ? [sql`f.ngay >= ${loc.tu}::date`] : []),
      ...(loc.den ? [sql`f.ngay <= ${loc.den}::date`] : []),
      ...(q
        ? [sql`(f.so_phieu ilike ${`%${q}%`} or f.ncc ilike ${`%${q}%`} or f.dien_giai ilike ${`%${q}%`} or exists (
            select 1 from kho_phieu_nhap_dong d2 join nhanh_products p2 on p2.business_id = f.khoa and p2.nhanh_id = d2.nhanh_product_id
            where d2.phieu_id = f.id and (p2.code ilike ${`%${q}%`} or p2.name ilike ${`%${q}%`})))`]
        : []),
    ],
    sql` and `,
  );
  const r = await db.execute<{
    id: number; so_phieu: string; ngay: string; ncc: string | null; nguoi_giao: string | null; nv_mua: string | null; dien_giai: string | null;
    tong_tien: string; tien_ck: string; gia_tri: string; boi: string | null; nhanh_trang_thai: string; nhanh_bill_id: string | null; nhanh_loi: string | null;
    dong: { id: number; pid: number; ten: string | null; ma: string | null; dvt: string | null; sl: number; don_gia: number; ty_le_ck: number; tien_ck: number; gia_tri: number }[] | null;
    luc: string;
  }>(sql`
    select f.id, f.so_phieu, to_char(f.ngay, 'YYYY-MM-DD') as ngay, f.ncc, f.nguoi_giao, f.nv_mua, f.dien_giai, f.tong_tien, f.tien_ck, f.gia_tri, u.display_name as boi, f.luc, f.nhanh_trang_thai, f.nhanh_bill_id, f.nhanh_loi,
      (select jsonb_agg(jsonb_build_object('id', d.id, 'pid', d.nhanh_product_id, 'ten', p.name, 'ma', p.code, 'dvt', p.raw->'units'->>'name', 'sl', d.sl, 'don_gia', d.don_gia, 'ty_le_ck', d.ty_le_ck, 'tien_ck', d.tien_ck, 'gia_tri', d.gia_tri) order by d.id)
         from kho_phieu_nhap_dong d left join nhanh_products p on p.business_id = f.khoa and p.nhanh_id = d.nhanh_product_id
        where d.phieu_id = f.id) as dong
    from kho_phieu_nhap f left join users u on u.id = f.boi
    where ${dk}
    order by f.ngay desc, f.id desc limit ${gioiHan}`);
  return r.rows.map((x) => ({
    id: Number(x.id), soPhieu: x.so_phieu, ngay: x.ngay, ncc: x.ncc, nguoiGiao: x.nguoi_giao, nvMua: x.nv_mua, dienGiai: x.dien_giai,
    tongTien: Number(x.tong_tien) || 0, tienCk: Number(x.tien_ck) || 0, giaTri: Number(x.gia_tri) || 0, boi: x.boi, luc: new Date(x.luc).toISOString(),
    nhanhTrangThai: x.nhanh_trang_thai, nhanhBillId: x.nhanh_bill_id == null ? null : Number(x.nhanh_bill_id), nhanhLoi: x.nhanh_loi,
    thieuGia: (x.dong ?? []).some((d) => !(Number(d.don_gia) > 0)),
    dong: (x.dong ?? []).map((d) => ({ id: Number(d.id), pid: Number(d.pid), ten: d.ten, ma: d.ma, dvt: d.dvt, sl: Number(d.sl), donGia: Number(d.don_gia) || 0, tyLeCk: Number(d.ty_le_ck) || 0, tienCk: Number(d.tien_ck) || 0, giaTri: Number(d.gia_tri) || 0 })),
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

/** Nhập / sửa đơn giá khi phiếu CHƯA đẩy sang Nhanh (phiếu do tài khoản kho lập chưa có giá). */
export async function suaGiaPhieu(khoa: string, id: number, dong: { id: number; donGia: number; tyLeCk: number }[]): Promise<string | null> {
  return db.transaction(async (tx) => {
    const f = await tx.execute<{ nhanh_trang_thai: string }>(sql`select nhanh_trang_thai from kho_phieu_nhap where id = ${id} and khoa = ${khoa} for update`);
    if (!f.rows[0]) return "Không tìm thấy phiếu.";
    if (!["chua", "loi"].includes(f.rows[0].nhanh_trang_thai)) return "Phiếu đã đẩy sang Nhanh hoặc đang chờ kiểm tra, không sửa giá được.";
    const cu = await tx.execute<{ id: number; sl: number }>(sql`select id, sl from kho_phieu_nhap_dong where phieu_id = ${id}`);
    const sl = new Map(cu.rows.map((x) => [Number(x.id), Number(x.sl)]));
    for (const d of dong) {
      const s = sl.get(d.id);
      if (s == null) return "Dòng hàng không thuộc phiếu này.";
      const t = tinhDongPhieu(s, d.donGia, d.tyLeCk);
      await tx.execute(sql`update kho_phieu_nhap_dong set don_gia = ${Math.round(d.donGia)}, ty_le_ck = ${d.tyLeCk}, tien_ck = ${t.tienCk}, gia_tri = ${t.giaTri} where id = ${d.id}`);
    }
    await tx.execute(sql`
      update kho_phieu_nhap f set
        tong_tien = x.tien, tien_ck = x.ck, gia_tri = x.tri
      from (select sum(sl * don_gia) as tien, sum(tien_ck) as ck, sum(gia_tri) as tri from kho_phieu_nhap_dong where phieu_id = ${id}) x
      where f.id = ${id}`);
    return null;
  });
}

export type KetQuaDay = { ok: true; billId: number } | { ok: false; loi: string };

/**
 * ĐẨY MỘT PHIẾU SANG NHANH (`/inventory/importother`). Giữ chỗ trước khi gọi để bấm hai lần không tạo hai phiếu: Nhanh không có
 * mã chống trùng và không xoá được qua API. Mạng lỗi → chua_ro, phải có người kiểm tra trên Nhanh, không tự gọi lại.
 * updateImportPrice = 0: không đổi giá nhập đang lưu trên Nhanh. Không gửi nhà cung cấp vì Nhanh cần mã NCC, CRM ghi tên vào mô tả.
 */
export async function dayPhieuSangNhanh(
  ch: { khoa: string; depotId: number | null; cred: Parameters<typeof postV3>[2] },
  id: number,
  userId: number,
): Promise<KetQuaDay> {
  if (!ch.depotId) return { ok: false, loi: "Cửa hàng chưa chọn kho Nhanh." };
  const ds = await db.execute<{ so_phieu: string; ngay: string; ncc: string | null; dien_giai: string | null; pid: number; sl: number; don_gia: string; ty_le_ck: string }>(sql`
    select f.so_phieu, to_char(f.ngay, 'YYYY-MM-DD') as ngay, f.ncc, f.dien_giai, d.nhanh_product_id as pid, d.sl, d.don_gia, d.ty_le_ck
    from kho_phieu_nhap f join kho_phieu_nhap_dong d on d.phieu_id = f.id
    where f.id = ${id} and f.khoa = ${ch.khoa} order by d.id`);
  if (!ds.rows.length) return { ok: false, loi: "Không tìm thấy phiếu." };
  if (ds.rows.some((d) => !(Number(d.don_gia) > 0))) return { ok: false, loi: "Phiếu còn dòng chưa có đơn giá. Nhập giá trước khi đẩy." };
  const giu = await db.execute(sql`
    update kho_phieu_nhap set nhanh_trang_thai = 'dang_day', nhanh_loi = null, nhanh_luc = now(), nhanh_boi = ${userId}
    where id = ${id} and khoa = ${ch.khoa} and nhanh_trang_thai in ('chua', 'loi')`);
  if (!giu.rowCount) return { ok: false, loi: "Phiếu đã đẩy hoặc đang được đẩy." };
  const dau = ds.rows[0];
  const ghiKq = (trangThai: string, billId: number | null, loi: string | null) =>
    db.execute(sql`update kho_phieu_nhap set nhanh_trang_thai = ${trangThai}, nhanh_bill_id = ${billId}, nhanh_loi = ${loi}, nhanh_luc = now() where id = ${id}`);
  const CHUA_RO = "Mạng lỗi lúc đẩy, chưa biết phiếu đã tạo trên Nhanh chưa. Kiểm tra trên Nhanh theo dấu [CRM:" + dau.so_phieu + "] rồi chọn kết quả.";
  let j: unknown;
  try {
    j = await postV3(
      "/inventory/importother",
      {
        depotId: ch.depotId,
        description: moTaPhieuNhanh({ soPhieu: dau.so_phieu, ngay: dau.ngay, ncc: dau.ncc, dienGiai: dau.dien_giai }),
        updateImportPrice: 0,
        products: ds.rows.map((d) => ({
          id: Number(d.pid),
          quantity: Number(d.sl),
          price: Number(d.don_gia),
          ...(Number(d.ty_le_ck) > 0 ? { discount: { type: "percent", value: Number(d.ty_le_ck) } } : {}),
        })),
      },
      ch.cred,
    );
  } catch {
    await ghiKq("chua_ro", null, CHUA_RO);
    return { ok: false, loi: CHUA_RO };
  }
  const kq = docKetQuaDayNhanh(j);
  if (kq.loai === "ok") {
    await ghiKq("da_day", kq.billId, null);
    return { ok: true, billId: kq.billId };
  }
  if (kq.loai === "tu_choi") {
    await ghiKq("loi", null, kq.loi);
    return { ok: false, loi: kq.loi };
  }
  await ghiKq("chua_ro", null, CHUA_RO);
  return { ok: false, loi: CHUA_RO };
}

/** Người kiểm tra trên Nhanh chọn kết quả cho phiếu chưa rõ. */
export async function chotPhieuChuaRo(khoa: string, id: number, daCo: boolean, billId: number | null): Promise<boolean> {
  const r = await db.execute(sql`
    update kho_phieu_nhap set
      nhanh_trang_thai = ${daCo ? "da_day" : "chua"}, nhanh_bill_id = ${daCo ? billId : null}, nhanh_loi = null
    where id = ${id} and khoa = ${khoa} and nhanh_trang_thai in ('chua_ro', 'dang_day')`);
  return (r.rowCount ?? 0) > 0;
}
