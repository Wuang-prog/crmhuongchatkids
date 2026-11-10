// ════════════════════════════════════════════════════════════════════════════
// SỔ KHO — phần tính thuần (10/11/2026, chủ gửi mẫu "Tổng hợp tồn kho" + "Sổ chi tiết vật tư hàng hoá" của phần mềm kế toán).
// Giá trị: dòng phiếu nhập CRM có đơn giá → giá trị thật của phiếu; tồn đầu có giá trị → giá trị đó; mọi dòng khác
// (xuất bán, nhập tay, hàng hoàn, mở thùng, phiếu Nhanh) → số lượng × giá vốn đang dùng của mã (sửa tay → bình quân → Nhanh).
// ════════════════════════════════════════════════════════════════════════════

export type TongXnt = {
  dauSl: number;
  dauGt: number;
  nhapSl: number;
  nhapGt: number;
  xuatSl: number;
  xuatGt: number;
  cuoiSl: number;
  cuoiGt: number;
};

/** Số gom từ CSDL cho một mã: `...Thuc` = phần có giá trị thật, `...Kg` = số lượng chưa có giá (tính theo giá vốn). */
export type GomXnt = {
  dauSl: number;
  dauGtThuc: number;
  dauKg: number;
  nhapSl: number;
  nhapGtThuc: number;
  nhapKg: number;
  xuatSl: number;
};

const tron = (n: number) => Math.round(n);

export function tinhXnt(g: GomXnt, giaVon: number): TongXnt {
  const dauGt = tron(g.dauGtThuc + g.dauKg * giaVon);
  const nhapGt = tron(g.nhapGtThuc + g.nhapKg * giaVon);
  const xuatGt = tron(g.xuatSl * giaVon);
  return {
    dauSl: g.dauSl,
    dauGt,
    nhapSl: g.nhapSl,
    nhapGt,
    xuatSl: g.xuatSl,
    xuatGt,
    cuoiSl: g.dauSl + g.nhapSl - g.xuatSl,
    cuoiGt: dauGt + nhapGt - xuatGt,
  };
}

export const XNT_RONG: TongXnt = { dauSl: 0, dauGt: 0, nhapSl: 0, nhapGt: 0, xuatSl: 0, xuatGt: 0, cuoiSl: 0, cuoiGt: 0 };

export function congXnt(ds: TongXnt[]): TongXnt {
  return ds.reduce(
    (t, x) => ({
      dauSl: t.dauSl + x.dauSl,
      dauGt: t.dauGt + x.dauGt,
      nhapSl: t.nhapSl + x.nhapSl,
      nhapGt: t.nhapGt + x.nhapGt,
      xuatSl: t.xuatSl + x.xuatSl,
      xuatGt: t.xuatGt + x.xuatGt,
      cuoiSl: t.cuoiSl + x.cuoiSl,
      cuoiGt: t.cuoiGt + x.cuoiGt,
    }),
    XNT_RONG,
  );
}

/** Mã không có số nào trong kỳ (không đầu, không nhập, không xuất) thì không hiện. */
export const coSoLieu = (x: TongXnt) => x.dauSl !== 0 || x.nhapSl !== 0 || x.xuatSl !== 0;

export type ButToanSo = {
  luc: string;
  /** Có dấu: + nhập, − xuất. */
  sl: number;
  /** Giá trị thật (dòng phiếu nhập có giá, tồn đầu có giá trị); null = tính theo giá vốn. */
  giaTri: number | null;
  loai: string;
  chungTu: string;
  dienGiai: string;
  /** Phiếu nhập CRM (id) hoặc đơn (shipping_orders.id) để bấm xem. */
  phieuId: number | null;
  donId: number | null;
};

export type DongSoChiTiet = ButToanSo & {
  donGia: number;
  nhapSl: number;
  nhapGt: number;
  xuatSl: number;
  xuatGt: number;
  tonSl: number;
  tonGt: number;
};

export type SoChiTiet = { dau: { sl: number; gt: number }; dong: DongSoChiTiet[]; cuoi: TongXnt };

/**
 * Sổ chi tiết một mã trong kỳ [tu, den]: dòng tồn đầu (kiểm kê) luôn vào số dư đầu kỳ; bút toán trước `tu` cộng dồn vào đầu kỳ;
 * bút toán trong kỳ liệt kê theo thời gian với tồn chạy. `ds` là mọi bút toán tới `den`, đã sắp theo thời gian.
 */
export function lapSoChiTiet(ds: ButToanSo[], tu: Date, giaVon: number): SoChiTiet {
  const moc = tu.getTime();
  const giaTri = (b: ButToanSo) => (b.giaTri != null ? b.giaTri : Math.abs(b.sl) * giaVon);
  let tonSl = 0;
  let tonGt = 0;
  const dong: DongSoChiTiet[] = [];
  for (const b of ds) {
    const trongKy = b.loai !== "ton_dau" && Date.parse(b.luc) >= moc;
    const gt = tron(giaTri(b));
    if (!trongKy) {
      tonSl += b.sl;
      tonGt += b.sl >= 0 ? gt : -gt;
      continue;
    }
    tonSl += b.sl;
    tonGt += b.sl >= 0 ? gt : -gt;
    dong.push({
      ...b,
      donGia: b.sl ? tron(gt / Math.abs(b.sl)) : 0,
      nhapSl: b.sl > 0 ? b.sl : 0,
      nhapGt: b.sl > 0 ? gt : 0,
      xuatSl: b.sl < 0 ? -b.sl : 0,
      xuatGt: b.sl < 0 ? gt : 0,
      tonSl,
      tonGt,
    });
  }
  const nhapSl = dong.reduce((t, d) => t + d.nhapSl, 0);
  const nhapGt = dong.reduce((t, d) => t + d.nhapGt, 0);
  const xuatSl = dong.reduce((t, d) => t + d.xuatSl, 0);
  const xuatGt = dong.reduce((t, d) => t + d.xuatGt, 0);
  const dau = { sl: tonSl - nhapSl + xuatSl, gt: tonGt - nhapGt + xuatGt };
  return { dau, dong, cuoi: { dauSl: dau.sl, dauGt: dau.gt, nhapSl, nhapGt, xuatSl, xuatGt, cuoiSl: tonSl, cuoiGt: tonGt } };
}

/** Lọc dòng báo cáo theo từ khoá mã / tên (không dấu) — trang Tổng hợp tồn kho và file Excel dùng chung. */
export function locTheoTuKhoa<T extends { ma: string | null; ten: string }>(ds: T[], q: string, boDau: (s: string) => string): T[] {
  const tim = boDau(q.trim().toLowerCase());
  return tim ? ds.filter((r) => boDau(`${r.ma ?? ""} ${r.ten}`.toLowerCase()).includes(tim)) : ds;
}
