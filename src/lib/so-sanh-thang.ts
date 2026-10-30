import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { doanhThuDonNhanh } from "@/lib/doanh-thu-don";
import { donTheoTrangThai, khachMoiCu, phieuLead } from "@/lib/bao-cao-tong-the";
import { coDonSan, tongDoanhThuSan } from "@/lib/doanh-thu-san";
import { doanhThuTheoNguon, type DongNguon } from "@/lib/doanh-thu-nguon";
import { soLieuMoiNguoi } from "@/lib/doanh-thu-team";
import { phanTichSanPham } from "@/lib/phan-tich-san-pham-db";
import { docGiaVonPhanTram, kyThanhNgay, tongChiPhiKy } from "@/lib/chi-phi";
import { tinhTaiChinh } from "@/lib/tai-chinh";
import { anhTonNgay, tongKhoJob, type TongKho } from "@/lib/kho";
import { donTinhDoanhThuSql, dongSpSql, slDongSql, tienDongSql } from "@/lib/tien-hang-don";
import { tiLe } from "@/lib/bao-cao-nhan-xet";
import { CHI_SO_GIA_VON, xemGiaVon } from "@/lib/quyen-tai-chinh";
import { danhGiaThang, duBaoCaThang, khoangSoSanh, type ChiSo, type DanhGia, type Khoang, type KhoangSoSanh } from "@/lib/so-sanh-thang-thuan";

// ════════════════════════════════════════════════════════════════════════════
// SO SÁNH THÁNG (28/10/2026) — gom MỌI chỉ số tháng này vs CÙNG KỲ tháng trước (+ cả tháng trước, dự báo
// cả tháng), rồi đánh giá Làm tốt / Chưa tốt / Cần cải thiện (lib/so-sanh-thang-thuan.ts). Dùng lại đúng
// các hàm số liệu của Báo cáo tổng thể / Sale & CSKH / Doanh thu Shopee / Kho — số khớp các trang đó.
// ════════════════════════════════════════════════════════════════════════════

const kyCua = (k: Khoang, nhan: string, giaTri: string): Ky => ({ kieu: "thang", giaTri, from: k.from, to: k.to, nhan });

async function sanLuong(projectId: number, k: Khoang, user: Pick<User, "role">): Promise<number> {
  const r = await db.execute<{ sl: string | null }>(sql`
    select sum(${slDongSql("p")}) as sl
    from shipping_orders s join leads l on l.id = s.lead_id, jsonb_array_elements(${dongSpSql("s")}) p
    where ${donTinhDoanhThuSql("s", projectId, k.from, k.to, user)} and ${tienDongSql("s", "p")} > 0`);
  return Number(r.rows[0]?.sl ?? 0) || 0;
}

async function viecCham(projectId: number, k: Khoang): Promise<{ denHan: number; daLam: number }> {
  const r = await db.execute<{ den_han: number; da_lam: number }>(sql`
    select count(*)::int as den_han, count(*) filter (where status in ('xong', 'da_lien_he'))::int as da_lam
    from care_tasks where project_id = ${projectId} and moc in (3, 7, 15, 30, 45, 60)
      and due_at >= ${k.from.toISOString()}::timestamptz and due_at <= ${k.to.toISOString()}::timestamptz`);
  return { denHan: Number(r.rows[0]?.den_han ?? 0), daLam: Number(r.rows[0]?.da_lam ?? 0) };
}

export async function soLieuKhoang(projectId: number, k: Khoang, user: Pick<User, "role">, giaVonPt: number | null, coSan: boolean) {
  const n = kyThanhNgay(k.from, k.to);
  const [dt, tt, lead, khach, cp, sl, cham, san] = await Promise.all([
    doanhThuDonNhanh(projectId, k.from, k.to, user),
    donTheoTrangThai(projectId, k, user),
    phieuLead(projectId, k, user),
    khachMoiCu(projectId, k, user),
    tongChiPhiKy(projectId, n.tu, n.den),
    sanLuong(projectId, k, user),
    viecCham(projectId, k),
    coSan ? tongDoanhThuSan(projectId, k.from, k.to) : Promise.resolve(null),
  ]);
  const tc = tinhTaiChinh({ doanhThu: dt.doanhThu, giaVonPhanTram: giaVonPt, chiPhi: cp.tong });
  const tongDonLen = tt.reduce((t, x) => t + x.soDon, 0);
  const huy = tt.filter((x) => x.status === "huy" || x.status === "tra_hang");
  const dtSan = san?.doanhThu ?? 0;
  return {
    doanhThu: dt.doanhThu,
    soDon: dt.soDon,
    doanhThuSan: dtSan,
    soDonSan: san?.soDon ?? 0,
    doanhThuTong: dt.doanhThu + dtSan,
    sanLuong: sl + (san?.soLuong ?? 0),
    tongDonLen,
    soHuy: huy.reduce((t, x) => t + x.soDon, 0),
    tienHuy: huy.reduce((t, x) => t + x.tien, 0),
    lead: lead.landing,
    hopThu: lead.hopThu,
    tyLeChot: lead.tiLeChot,
    khachMoi: khach.moi,
    khachCu: khach.cu,
    chiPhiPr: tc.chiPhiPr,
    tongChiPhi: tc.tongChiPhi,
    loiNhuan: giaVonPt == null ? null : tc.loiNhuan,
    bienLoiNhuan: giaVonPt == null ? null : tc.bienLoiNhuan,
    cham,
  };
}

export type DongSale = { ten: string; nhom: string; nay: number; truoc: number; soDon: number; soDonTruoc: number };
export type DongSp = { ten: string; nay: number; truoc: number; soLuong: number };

export type SoSanhThang = {
  khoang: KhoangSoSanh;
  chiSo: ChiSo[];
  duBao: { doanhThuTong: number; soDon: number } | null;
  sale: DongSale[];
  nguon: DongNguon[];
  spTang: DongSp[];
  spGiam: DongSp[];
  kho: { nay: TongKho | null; truoc: (TongKho & { ngay: string }) | null; ngayCanSo: string };
  danhGia: DanhGia;
  /** Người xem được giá vốn / lợi nhuận (admin, kế toán) — QL thì các chỉ số đó đã bị bỏ ở máy chủ. */
  xemGiaVon: boolean;
  giaVonPhanTram: number | null;
};

export async function soSanhThang(projectId: number, thang: string, user: Pick<User, "role">): Promise<SoSanhThang> {
  const k = khoangSoSanh(thang);
  const [giaVonPt, coSan] = await Promise.all([docGiaVonPhanTram(projectId), coDonSan(projectId)]);
  const kyNay = kyCua(k.nay, `tháng ${thang.slice(5)}/${thang.slice(0, 4)}`, thang);
  const kyTruoc = kyCua(k.cungKy, "cùng kỳ tháng trước", k.thangTruoc);
  const ngayCuoiThangTruoc = new Date(k.caThangTruoc.to.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
  const [a, b, caT, nvNay, nvTruoc, nguon, sp, khoNay, khoTruoc] = await Promise.all([
    soLieuKhoang(projectId, k.nay, user, giaVonPt, coSan),
    soLieuKhoang(projectId, k.cungKy, user, giaVonPt, coSan),
    k.dangChay ? doanhThuDonNhanh(projectId, k.caThangTruoc.from, k.caThangTruoc.to, user) : Promise.resolve(null),
    soLieuMoiNguoi(projectId, kyNay, user),
    soLieuMoiNguoi(projectId, kyTruoc, user),
    doanhThuTheoNguon(projectId, k.nay, k.cungKy, user),
    phanTichSanPham(projectId, k.nay.from, k.nay.to, k.cungKy.from, k.cungKy.to, user, 300),
    tongKhoJob(projectId).catch(() => null),
    anhTonNgay(projectId, ngayCuoiThangTruoc).catch(() => null),
  ]);
  const caTSan = k.dangChay && coSan ? await tongDoanhThuSan(projectId, k.caThangTruoc.from, k.caThangTruoc.to) : null;

  const tb = (dt: number, d: number) => (d ? Math.round(dt / d) : null);
  const soDonTong = (x: typeof a) => x.soDon + x.soDonSan;
  const cs = (o: Omit<ChiSo, "nhom"> & { nhom?: string }, nhom: string): ChiSo => ({ ...o, nhom: o.nhom ?? nhom });
  const chiSo: ChiSo[] = [
    cs({ khoa: "doanh_thu_tong", ten: "Tổng doanh thu", nay: a.doanhThuTong, truoc: b.doanhThuTong, donVi: "tien", huong: "cao",
         caThangTruoc: caT ? caT.doanhThu + (caTSan?.doanhThu ?? 0) : null }, "Doanh thu"),
    cs({ khoa: "doanh_thu", ten: "Doanh thu đơn CRM / Nhanh", nay: a.doanhThu, truoc: b.doanhThu, donVi: "tien", huong: "cao", caThangTruoc: caT?.doanhThu ?? null }, "Doanh thu"),
    ...(coSan
      ? [cs({ khoa: "doanh_thu_shopee", ten: "Doanh thu Shopee", nay: a.doanhThuSan, truoc: b.doanhThuSan, donVi: "tien", huong: "cao", caThangTruoc: caTSan?.doanhThu ?? null }, "Doanh thu")]
      : []),
    cs({ khoa: "so_don", ten: "Số đơn (gồm Shopee)", nay: soDonTong(a), truoc: soDonTong(b), donVi: "so", huong: "cao",
         caThangTruoc: caT ? caT.soDon + (caTSan?.soDon ?? 0) : null }, "Doanh thu"),
    cs({ khoa: "gia_tri_tb", ten: "Giá trị trung bình / đơn", nay: tb(a.doanhThuTong, soDonTong(a)), truoc: tb(b.doanhThuTong, soDonTong(b)), donVi: "tien", huong: "cao" }, "Doanh thu"),
    cs({ khoa: "san_luong", ten: "Sản lượng bán (sản phẩm)", nay: a.sanLuong, truoc: b.sanLuong, donVi: "so", huong: "cao" }, "Doanh thu"),
    cs({ khoa: "ty_le_huy", ten: "Tỷ lệ huỷ / hoàn", nay: tiLe(a.soHuy, a.tongDonLen), truoc: tiLe(b.soHuy, b.tongDonLen), donVi: "pt", huong: "thap" }, "Doanh thu"),
    cs({ khoa: "tien_huy", ten: "Tiền hàng huỷ / hoàn", nay: a.tienHuy, truoc: b.tienHuy, donVi: "tien", huong: "thap" }, "Doanh thu"),

    cs({ khoa: "khach_mua", ten: "Khách mua", nay: a.khachMoi + a.khachCu, truoc: b.khachMoi + b.khachCu, donVi: "so", huong: "cao" }, "Khách hàng"),
    cs({ khoa: "khach_moi", ten: "Khách mới", nay: a.khachMoi, truoc: b.khachMoi, donVi: "so", huong: "cao" }, "Khách hàng"),
    cs({ khoa: "khach_quay_lai", ten: "Khách quay lại mua", nay: a.khachCu, truoc: b.khachCu, donVi: "so", huong: "cao" }, "Khách hàng"),
    cs({ khoa: "ty_le_quay_lai", ten: "Tỷ lệ khách quay lại", nay: tiLe(a.khachCu, a.khachMoi + a.khachCu), truoc: tiLe(b.khachCu, b.khachMoi + b.khachCu), donVi: "pt", huong: "cao" }, "Khách hàng"),

    cs({ khoa: "lead", ten: "Khách tiềm năng mới (quảng cáo / landing)", nay: a.lead, truoc: b.lead, donVi: "so", huong: "cao" }, "Marketing"),
    cs({ khoa: "hop_thu", ten: "Khách mới từ hộp thư page", nay: a.hopThu, truoc: b.hopThu, donVi: "so", huong: "cao" }, "Marketing"),
    cs({ khoa: "ty_le_chot", ten: "Tỷ lệ chốt khách tiềm năng", nay: a.tyLeChot, truoc: b.tyLeChot, donVi: "pt", huong: "cao" }, "Marketing"),
    cs({ khoa: "chi_phi_pr", ten: "Chi phí quảng cáo / PR", nay: a.chiPhiPr, truoc: b.chiPhiPr, donVi: "tien", huong: "thap" }, "Marketing"),
    cs({ khoa: "roas", ten: "Doanh thu trên 1 đồng quảng cáo", nay: a.chiPhiPr ? Math.round((a.doanhThuTong / a.chiPhiPr) * 10) / 10 : null,
         truoc: b.chiPhiPr ? Math.round((b.doanhThuTong / b.chiPhiPr) * 10) / 10 : null, donVi: "so", huong: "cao", ghiChu: "lần" }, "Marketing"),
    cs({ khoa: "cp_don", ten: "Chi phí quảng cáo / đơn", nay: tb(a.chiPhiPr, soDonTong(a)), truoc: tb(b.chiPhiPr, soDonTong(b)), donVi: "tien", huong: "thap" }, "Marketing"),

    cs({ khoa: "tong_chi_phi", ten: "Tổng chi phí (QC + vận hành)", nay: a.tongChiPhi, truoc: b.tongChiPhi, donVi: "tien", huong: "thap" }, "Tài chính"),
    cs({ khoa: "loi_nhuan", ten: "Lợi nhuận tạm tính", nay: a.loiNhuan, truoc: b.loiNhuan, donVi: "tien", huong: "cao" }, "Tài chính"),
    cs({ khoa: "bien_loi_nhuan", ten: "Biên lợi nhuận", nay: a.bienLoiNhuan, truoc: b.bienLoiNhuan, donVi: "pt", huong: "cao" }, "Tài chính"),

    cs({ khoa: "cham_den_han", ten: "Việc chăm sóc đến hạn", nay: a.cham.denHan, truoc: b.cham.denHan, donVi: "so", huong: "trung" }, "Chăm sóc khách"),
    cs({ khoa: "cham_hoan_thanh", ten: "Tỷ lệ làm việc chăm sóc", nay: tiLe(a.cham.daLam, a.cham.denHan), truoc: tiLe(b.cham.daLam, b.cham.denHan), donVi: "pt", huong: "cao" }, "Chăm sóc khách"),
  ];

  // Sale: so từng người cùng kỳ.
  const tr = new Map(nvTruoc.nguoi.map((x) => [x.id, x]));
  const sale: DongSale[] = nvNay.nguoi
    .map((x) => ({ ten: x.ten, nhom: x.nhom, nay: x.doanhThu, truoc: tr.get(x.id)?.doanhThu ?? 0, soDon: x.soDon, soDonTruoc: tr.get(x.id)?.soDon ?? 0 }))
    .filter((x) => x.nay > 0 || x.truoc > 0)
    .sort((p, q) => q.nay - p.nay);

  // Sản phẩm tăng / giảm mạnh (bỏ SP lặt vặt < 1% doanh thu).
  const nguong = sp.tongDoanhThu * 0.01;
  const dsSp = sp.ds.filter((s) => Math.max(s.doanhThu, s.doanhThuKyTruoc) >= nguong).map((s) => ({ ten: s.ten, nay: s.doanhThu, truoc: s.doanhThuKyTruoc, soLuong: s.soLuong }));
  const spTang = dsSp.filter((s) => s.nay > s.truoc).sort((p, q) => q.nay - q.truoc - (p.nay - p.truoc)).slice(0, 8);
  const spGiam = dsSp.filter((s) => s.nay < s.truoc).sort((p, q) => p.nay - p.truoc - (q.nay - q.truoc)).slice(0, 8);

  // Nhận xét bổ sung: sale, sản phẩm, kho.
  const them: DanhGia = { tot: [], chuaTot: [], caiThien: [] };
  const saleTang = sale.filter((s) => s.truoc > 0 && s.nay >= s.truoc * 1.1).slice(0, 3);
  const saleGiam = sale.filter((s) => s.truoc > 0 && s.nay <= s.truoc * 0.8);
  if (saleTang.length) them.tot.push(`Sale tăng doanh số: ${saleTang.map((s) => s.ten).join(", ")}.`);
  if (saleGiam.length) {
    them.chuaTot.push(`Sale giảm doanh số trên 20%: ${saleGiam.slice(0, 5).map((s) => s.ten).join(", ")}.`);
    them.caiThien.push(`Kèm cặp / xem lại nguồn khách được chia cho: ${saleGiam.slice(0, 5).map((s) => s.ten).join(", ")}.`);
  }
  if (spTang[0]) them.tot.push(`Sản phẩm tăng mạnh: ${spTang.slice(0, 3).map((s) => s.ten).join(", ")}.`);
  if (spGiam[0]) {
    them.chuaTot.push(`Sản phẩm giảm mạnh: ${spGiam.slice(0, 3).map((s) => s.ten).join(", ")}.`);
    them.caiThien.push(`Kiểm tra tồn kho, giá và quảng cáo của: ${spGiam.slice(0, 3).map((s) => s.ten).join(", ")}.`);
  }
  if (khoNay && khoNay.soMaHet + khoNay.soMaSapHet > 0) {
    them.chuaTot.push(`Kho: ${khoNay.soMaHet} mã hết hàng, ${khoNay.soMaSapHet} mã sắp hết — dễ mất đơn.`);
    them.caiThien.push("Lên kế hoạch nhập hàng cho mã hết / sắp hết bán chạy (xem tab Kho, cột Đủ bán).");
  }
  const day = xemGiaVon(user.role);
  if (giaVonPt == null && day) them.caiThien.push("Khai % giá vốn ở Marketing · chi phí để tính được lợi nhuận tháng.");
  // QL (30/10/2026): bỏ tổng chi phí / lợi nhuận / biên khỏi chỉ số VÀ khỏi đánh giá; giá trị tồn = 0 (trang ẩn dòng).
  const chiSoXem = day ? chiSo : chiSo.filter((c) => !CHI_SO_GIA_VON.has(c.khoa));
  const anTien = <T extends { giaTriTon: number } | null>(x: T): T => (day || !x ? x : { ...x, giaTriTon: 0 });

  return {
    khoang: k,
    chiSo: chiSoXem,
    duBao: k.dangChay ? { doanhThuTong: duBaoCaThang(a.doanhThuTong, k.soNgay, k.soNgayThang), soDon: duBaoCaThang(soDonTong(a), k.soNgay, k.soNgayThang) } : null,
    sale,
    nguon,
    spTang,
    spGiam,
    kho: { nay: anTien(khoNay), truoc: anTien(khoTruoc), ngayCanSo: ngayCuoiThangTruoc },
    danhGia: danhGiaThang(chiSoXem, them),
    giaVonPhanTram: day ? giaVonPt : null,
    xemGiaVon: day,
  };
}
