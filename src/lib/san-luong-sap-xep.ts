// ════════════════════════════════════════════════════════════════════════════
// SẮP XẾP BẢNG SẢN LƯỢNG THEO THÁNG (17/11/2026 — chủ: "thêm tính năng sắp xếp theo thứ tự tăng giảm"). Thuần, test ở
// san-luong-sap-xep.test.ts. Trang /bao-cao-san-luong và file Excel dùng chung để file đúng thứ tự đang xem.
// Cột: ma (mã hàng) · ten · t1…t12 · nam (cả năm) · qua (quà tặng). Bấm cột mới: chữ → tăng dần (A→Z), số → giảm dần (lớn trước).
// ════════════════════════════════════════════════════════════════════════════

export type KhoaSapXep = "ma" | "ten" | "nam" | "qua" | `t${number}`;
export type SapXep = { khoa: KhoaSapXep; tang: boolean };

export const SAP_XEP_MAC_DINH: SapXep = { khoa: "nam", tang: false };

const laKhoa = (v: unknown): v is KhoaSapXep =>
  v === "ma" || v === "ten" || v === "nam" || v === "qua" || (typeof v === "string" && /^t([1-9]|1[0-2])$/.test(v));
export const laCotChu = (k: KhoaSapXep) => k === "ma" || k === "ten";

export function docSapXep(sx: unknown, chieu: unknown): SapXep {
  if (!laKhoa(sx)) return SAP_XEP_MAC_DINH;
  return { khoa: sx, tang: chieu === "tang" ? true : chieu === "giam" ? false : laCotChu(sx) };
}

/** Bấm vào cột: đang xếp cột đó thì đảo chiều, cột khác thì chiều mặc định của cột. */
export function bamCot(hienTai: SapXep, khoa: KhoaSapXep): SapXep {
  return hienTai.khoa === khoa ? { khoa, tang: !hienTai.tang } : { khoa, tang: laCotChu(khoa) };
}

type Dong = { maHang: string | null; ten: string; sl: number[]; tien: number[]; tongSl: number; tongTien: number; tang: number };

export function sapXepDong<D extends Dong>(ds: D[], s: SapXep, xemTien: boolean): D[] {
  const giaTri = (d: D): number => {
    if (s.khoa === "nam") return xemTien ? d.tongTien : d.tongSl;
    if (s.khoa === "qua") return d.tang;
    const i = Number(s.khoa.slice(1)) - 1;
    return (xemTien ? d.tien : d.sl)[i] ?? 0;
  };
  const chu = (d: D) => (s.khoa === "ma" ? d.maHang : d.ten);
  return [...ds].sort((a, b) => {
    let c: number;
    if (laCotChu(s.khoa)) {
      const x = chu(a);
      const y = chu(b);
      // Không có mã hàng luôn xuống cuối, bất kể chiều.
      if (!x || !y) return !x && !y ? 0 : !x ? 1 : -1;
      c = x.localeCompare(y, "vi", { numeric: true, sensitivity: "base" });
    } else c = giaTri(a) - giaTri(b);
    if (!s.tang) c = -c;
    // Bằng nhau → cả năm giảm dần rồi tên, để thứ tự ổn định.
    return c || b.tongSl - a.tongSl || a.ten.localeCompare(b.ten, "vi");
  });
}
